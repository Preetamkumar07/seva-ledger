"""FEFO (First Expired, First Out) inventory allocation engine.

Attempts to load the compiled C99 shared library (`fefo.dll` / `libfefo.so`) via
`ctypes` for native execution, and seamlessly falls back to a verified Python
implementation when the shared library is unavailable or architecture-mismatched
(e.g., 32-bit MinGW DLL loaded into 64-bit Python).
"""

import ctypes
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path


@dataclass
class BatchInput:
    batch_id: int
    expiry_date: datetime | None
    available_qty: Decimal


@dataclass
class AllocationSlice:
    batch_id: int
    allocated_qty: Decimal


class _CFefoBatchInput(ctypes.Structure):
    _fields_ = [
        ("batch_id", ctypes.c_int64),
        ("expiry_epoch", ctypes.c_int64),
        ("available_qty", ctypes.c_double),
    ]


class _CFefoAllocationResult(ctypes.Structure):
    _fields_ = [
        ("batch_id", ctypes.c_int64),
        ("allocated_qty", ctypes.c_double),
    ]


def _load_c_library():
    root = Path(__file__).resolve().parents[3]
    candidates = [
        root / "c_modules" / "fefo" / "libfefo.so",
        root / "c_modules" / "fefo" / "fefo.dll",
    ]
    for path in candidates:
        if not path.exists():
            continue
        try:
            lib = ctypes.CDLL(str(path))
            lib.fefo_allocate.argtypes = [
                ctypes.POINTER(_CFefoBatchInput),
                ctypes.c_int,
                ctypes.c_int64,
                ctypes.c_double,
                ctypes.POINTER(_CFefoAllocationResult),
                ctypes.c_int,
                ctypes.POINTER(ctypes.c_int),
                ctypes.POINTER(ctypes.c_double),
            ]
            lib.fefo_allocate.restype = ctypes.c_int
            return lib
        except OSError:
            continue
    return None


_C_LIB = _load_c_library()


def _to_epoch(dt: datetime | None) -> int:
    if dt is None:
        return 0
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp())


def allocate_fefo_python(
    batches: list[BatchInput],
    requested_qty: Decimal,
    now: datetime | None = None,
) -> tuple[list[AllocationSlice], Decimal, bool]:
    """Pure-Python FEFO implementation matching c_modules/fefo/fefo.c."""
    if requested_qty <= Decimal("0"):
        raise ValueError("requested_qty must be positive")

    ref_time = now or datetime.now(timezone.utc)
    if ref_time.tzinfo is None:
        ref_time = ref_time.replace(tzinfo=timezone.utc)
    current_epoch = int(ref_time.timestamp())

    eligible: list[tuple[int, int, int, Decimal]] = []
    for b in batches:
        if b.available_qty <= Decimal("0"):
            continue
        exp_epoch = _to_epoch(b.expiry_date)
        if exp_epoch > 0 and exp_epoch < current_epoch:
            continue
        no_exp_flag = 1 if exp_epoch <= 0 else 0
        eligible.append((no_exp_flag, exp_epoch, b.batch_id, b.available_qty))

    eligible.sort(key=lambda item: (item[0], item[1], item[2]))

    remaining = requested_qty
    slices: list[AllocationSlice] = []
    total = Decimal("0")

    for _, _, batch_id, avail in eligible:
        if remaining <= Decimal("0"):
            break
        take = min(avail, remaining).quantize(Decimal("0.01"))
        if take > Decimal("0"):
            slices.append(AllocationSlice(batch_id=batch_id, allocated_qty=take))
            total += take
            remaining -= take

    is_full = remaining <= Decimal("0")
    return slices, total, is_full


def allocate_fefo_c(
    batches: list[BatchInput],
    requested_qty: Decimal,
    now: datetime | None = None,
) -> tuple[list[AllocationSlice], Decimal, bool] | None:
    """Execute FEFO via C99 shared library if loaded; returns None if unavailable."""
    if _C_LIB is None:
        return None
    if requested_qty <= Decimal("0"):
        raise ValueError("requested_qty must be positive")
    n = len(batches)
    if n == 0:
        return [], Decimal("0"), False

    ref_time = now or datetime.now(timezone.utc)
    if ref_time.tzinfo is None:
        ref_time = ref_time.replace(tzinfo=timezone.utc)
    current_epoch = int(ref_time.timestamp())

    in_arr = (_CFefoBatchInput * n)()
    for i, b in enumerate(batches):
        in_arr[i] = _CFefoBatchInput(
            batch_id=b.batch_id,
            expiry_epoch=_to_epoch(b.expiry_date),
            available_qty=float(b.available_qty),
        )

    out_arr = (_CFefoAllocationResult * n)()
    out_count = ctypes.c_int(0)
    out_total = ctypes.c_double(0.0)

    rc = _C_LIB.fefo_allocate(
        in_arr,
        n,
        ctypes.c_int64(current_epoch),
        float(requested_qty),
        out_arr,
        n,
        ctypes.byref(out_count),
        ctypes.byref(out_total),
    )
    if rc < 0:
        raise ValueError("C FEFO engine rejected allocation arguments")

    slices = [
        AllocationSlice(
            batch_id=int(out_arr[i].batch_id),
            allocated_qty=Decimal(f"{out_arr[i].allocated_qty:.2f}"),
        )
        for i in range(out_count.value)
    ]
    total = Decimal(f"{out_total.value:.2f}")
    return slices, total, (rc == 0)


def run_fefo_allocation(
    batches: list[BatchInput],
    requested_qty: Decimal,
    now: datetime | None = None,
) -> dict:
    """Run FEFO allocation preferring C ctypes and falling back to Python."""
    c_res = allocate_fefo_c(batches, requested_qty, now=now)
    if c_res is not None:
        slices, total, is_full = c_res
        engine = "C_CTYPES"
    else:
        slices, total, is_full = allocate_fefo_python(batches, requested_qty, now=now)
        engine = "PYTHON_FALLBACK"

    return {
        "slices": slices,
        "total_allocated": total,
        "is_full": is_full,
        "algorithm_used": engine,
        "c_library_loaded": _C_LIB is not None,
    }
