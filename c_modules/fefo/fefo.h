#ifndef SEVA_FEFO_H
#define SEVA_FEFO_H

#include <stdint.h>

#ifdef _WIN32
  #ifdef FEFO_EXPORTS
    #define FEFO_API __declspec(dllexport)
  #else
    #define FEFO_API
  #endif
#else
  #define FEFO_API __attribute__((visibility("default")))
#endif

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int64_t batch_id;
    int64_t expiry_epoch; /* Unix epoch seconds; 0 = no expiry */
    double available_qty;
} FefoBatchInput;

typedef struct {
    int64_t batch_id;
    double allocated_qty;
} FefoAllocationResult;

/*
 * Allocate requested_qty across batches using First Expired, First Out (FEFO).
 * - Excludes expired batches (expiry_epoch != 0 && expiry_epoch < current_epoch)
 * - Excludes non-positive quantities (available_qty <= 0)
 * - Sorts earliest expiry first (non-expiring batches last, tie-break by batch_id)
 * - Supports partial allocation
 *
 * Returns:
 *   0  -> full requested_qty allocated
 *   1  -> partial or zero allocation (insufficient eligible stock)
 *  -1  -> invalid arguments
 */
FEFO_API int fefo_allocate(
    const FefoBatchInput* batches,
    int num_batches,
    int64_t current_epoch,
    double requested_qty,
    FefoAllocationResult* out_allocations,
    int max_allocations,
    int* out_count,
    double* out_total_allocated
);

#ifdef __cplusplus
}
#endif

#endif /* SEVA_FEFO_H */
