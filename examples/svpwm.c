/* C99 teaching example: common-mode injection in the linear range.
 * This is not a register driver, a safety limiter, or actual gate timing.
 * v[] is phase-to-neutral voltage reference in volts, vdc is volts.
 */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stddef.h>

static int centered_modulate(const double v[3], double vdc, double duty[3])
{
    if (!v || !duty || !isfinite(vdc) || vdc <= 0.0) return 0;
    double lo = INFINITY, hi = -INFINITY;
    for (int i = 0; i < 3; ++i) {
        if (!isfinite(v[i])) return 0;
        lo = fmin(lo, v[i]); hi = fmax(hi, v[i]);
    }
    if (hi - lo > vdc) return 0; /* Out of the linear range: refuse. */
    const double offset = 0.5 * hi + 0.5 * lo;
    double next[3];
    for (int i = 0; i < 3; ++i)
        next[i] = fmin(1.0, fmax(0.0, 0.5 + (v[i] - offset)/vdc));
    for (int i = 0; i < 3; ++i) duty[i] = next[i];
    return 1;
}

int main(void)
{
    const double v[] = {40.0, -20.0, -20.0}, zero[] = {0, 0, 0};
    const double limit[] = {50.0, -50.0, 0};
    const double beyond[] = {55.0, -50.0, 0};
    double d[3];
    assert(centered_modulate(v, 100.0, d));
    assert(fabs(d[0] - 0.8) < 1e-12 && fabs(d[1] - 0.2) < 1e-12);
    assert(fabs((d[0]-d[1])*100 - (v[0]-v[1])) < 1e-12);
    assert(centered_modulate(zero, 100, d) && d[0] == 0.5);
    assert(centered_modulate(limit, 100, d) && d[0] == 1 && d[1] == 0);
    assert(!centered_modulate(beyond, 100, d) && d[0] == 1);
    assert(!centered_modulate(v, 0.0, d));
    puts("PASS SVPWM: centered duty, line voltage, zero, boundary, refusal");
    return 0;
}
