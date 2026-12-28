# SEVA-LEDGER C99 FEFO Engine (`c_modules/fefo`)

Implements the core **First Expired, First Out (FEFO)** inventory allocation algorithm in portable C99, exposed as a shared library for Python `ctypes` and as a standalone CLI binary (`fefo_cli`).

## Rules Implemented
1. Exclude depleted batches (`available_qty <= 0`).
2. Exclude expired batches (`expiry_epoch > 0 && expiry_epoch < current_epoch`).
3. Sort eligible batches by earliest `expiry_epoch` ascending (non-expiring batches `expiry_epoch == 0` last; deterministic tie-break by `batch_id`).
4. Allocate across multiple batches until `requested_qty` is satisfied or eligible stock runs out (supporting partial allocation).

## Compilation

### Linux / Docker (64-bit `.so`)
```bash
gcc -O2 -Wall -Wextra -std=c99 -fPIC -shared fefo.c -o libfefo.so
gcc -O2 -Wall -Wextra -std=c99 -DFEFO_CLI fefo.c -o fefo_cli
```

### Windows (MinGW / Mingw-w64)
```powershell
gcc -O2 -Wall -Wextra -std=c99 -shared fefo.c -o fefo.dll
gcc -O2 -Wall -Wextra -std=c99 -DFEFO_CLI fefo.c -o fefo_cli.exe
```

> **Note on Architecture Matching (`ctypes`)**: Python and the compiled DLL/SO must share the same CPU architecture (both 64-bit or both 32-bit). If `ctypes` cannot load the DLL due to architecture mismatch (e.g., 32-bit `mingw32` DLL with 64-bit Python), `backend/app/services/fefo_engine.py` automatically falls back to its verified Python FEFO implementation.
