#define FEFO_EXPORTS
#include "fefo.h"
#include <stdlib.h>
#include <string.h>

typedef struct {
    int64_t batch_id;
    int64_t expiry_epoch;
    double available_qty;
} EligibleBatch;

static int compare_fefo(const void* a, const void* b) {
    const EligibleBatch* ba = (const EligibleBatch*)a;
    const EligibleBatch* bb = (const EligibleBatch*)b;

    /* Non-expiring (0) goes after dated batches */
    int a_no_exp = (ba->expiry_epoch <= 0);
    int b_no_exp = (bb->expiry_epoch <= 0);
    if (a_no_exp != b_no_exp) {
        return a_no_exp ? 1 : -1;
    }

    if (ba->expiry_epoch < bb->expiry_epoch) return -1;
    if (ba->expiry_epoch > bb->expiry_epoch) return 1;

    if (ba->batch_id < bb->batch_id) return -1;
    if (ba->batch_id > bb->batch_id) return 1;
    return 0;
}

FEFO_API int fefo_allocate(
    const FefoBatchInput* batches,
    int num_batches,
    int64_t current_epoch,
    double requested_qty,
    FefoAllocationResult* out_allocations,
    int max_allocations,
    int* out_count,
    double* out_total_allocated
) {
    if (!out_count || !out_total_allocated) {
        return -1;
    }
    *out_count = 0;
    *out_total_allocated = 0.0;

    if (requested_qty <= 0.0 || num_batches < 0) {
        return -1;
    }
    if (num_batches == 0) {
        return 1;
    }
    if (!batches || !out_allocations || max_allocations <= 0) {
        return -1;
    }

    EligibleBatch* eligible = (EligibleBatch*)malloc((size_t)num_batches * sizeof(EligibleBatch));
    if (!eligible) {
        return -1;
    }

    int eligible_count = 0;
    for (int i = 0; i < num_batches; i++) {
        double qty = batches[i].available_qty;
        int64_t exp = batches[i].expiry_epoch;
        if (qty <= 1e-9) {
            continue;
        }
        /* Exclude expired stock */
        if (exp > 0 && exp < current_epoch) {
            continue;
        }
        eligible[eligible_count].batch_id = batches[i].batch_id;
        eligible[eligible_count].expiry_epoch = exp;
        eligible[eligible_count].available_qty = qty;
        eligible_count++;
    }

    if (eligible_count == 0) {
        free(eligible);
        return 1;
    }

    qsort(eligible, (size_t)eligible_count, sizeof(EligibleBatch), compare_fefo);

    double remaining = requested_qty;
    int count = 0;
    double total = 0.0;

    for (int i = 0; i < eligible_count && remaining > 1e-9 && count < max_allocations; i++) {
        double take = eligible[i].available_qty < remaining ? eligible[i].available_qty : remaining;
        if (take > 1e-9) {
            out_allocations[count].batch_id = eligible[i].batch_id;
            out_allocations[count].allocated_qty = take;
            count++;
            total += take;
            remaining -= take;
        }
    }

    free(eligible);

    *out_count = count;
    *out_total_allocated = total;

    return (remaining <= 1e-9) ? 0 : 1;
}

#ifdef FEFO_CLI
#include <stdio.h>

/*
 * Standalone CLI test harness:
 * Usage: fefo_cli <current_epoch> <requested_qty> <batch_id:expiry_epoch:qty> ...
 * Outputs JSON-like lines: batch_id,allocated_qty
 */
int main(int argc, char** argv) {
    if (argc < 4) {
        fprintf(stderr, "Usage: %s <current_epoch> <requested_qty> <id:exp:qty>...\n", argv[0]);
        return 2;
    }

    int64_t current_epoch = strtoll(argv[1], NULL, 10);
    double requested_qty = strtod(argv[2], NULL);
    int n = argc - 3;

    FefoBatchInput* inputs = (FefoBatchInput*)calloc((size_t)n, sizeof(FefoBatchInput));
    FefoAllocationResult* outputs = (FefoAllocationResult*)calloc((size_t)n, sizeof(FefoAllocationResult));

    for (int i = 0; i < n; i++) {
        char* end1 = NULL;
        char* end2 = NULL;
        long long bid = strtoll(argv[i + 3], &end1, 10);
        if (!end1 || *end1 != ':') {
            free(inputs);
            free(outputs);
            return 3;
        }
        long long exp = strtoll(end1 + 1, &end2, 10);
        if (!end2 || *end2 != ':') {
            free(inputs);
            free(outputs);
            return 3;
        }
        double qty = strtod(end2 + 1, NULL);
        inputs[i].batch_id = (int64_t)bid;
        inputs[i].expiry_epoch = (int64_t)exp;
        inputs[i].available_qty = qty;
    }

    int out_count = 0;
    double total = 0.0;
    int rc = fefo_allocate(inputs, n, current_epoch, requested_qty, outputs, n, &out_count, &total);

    printf("STATUS:%d TOTAL:%.4f COUNT:%d\n", rc, total, out_count);
    for (int i = 0; i < out_count; i++) {
        printf("%ld:%.4f\n", (long)outputs[i].batch_id, outputs[i].allocated_qty);
    }

    free(inputs);
    free(outputs);
    return 0;
}
#endif
