/* Exact offline showcase model, NOT the handbook back-calculation example.
 * cc -std=c99 -O2 -Wall -Wextra pi_showcase.c -lm -o pi_showcase
 * ./pi_showcase 0.65 > trace.csv
 * CSV stdout; 4-6 s trapezoidal IAE stderr. No hardware access.
 * Sample before update; forward Euler plant; no fast-math required/assumed.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <assert.h>
#define N 501
static const double dt = 0.02;
static double reference(double t) { return t < 4.0 ? 0.96 : 0.32; }
static void run(double limit, int conditional, double points[N]) {
    double velocity = 0.0, integral = 0.0;
    int k;
    for (k = 0; k < N; ++k) {
        double t = k * dt, error, raw, actual;
        points[k] = velocity;
        error = reference(t) - velocity;
        raw = 2.4 * error + integral;
        actual = fmax(-limit, fmin(limit, raw));
        if (!conditional || raw == actual || (raw > limit && error < 0.0) ||
            (raw < -limit && error > 0.0)) integral += 1.65 * error * dt;
        velocity += dt * (actual - velocity) / 0.62;
    }
}
static double iae(const double points[N]) {
    double result = 0.0;
    int i;
    for (i = 200; i < 300; ++i)
        result += 0.5 * dt * (fabs(points[i] - 0.32) + fabs(points[i+1] - 0.32));
    return result;
}
int main(int argc, char **argv) {
    double limit = 0.65, plain[N], conditional[N];
    int i;
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        const double limits[] = {0.45, 0.65, 0.85, 0.90};
        for (i = 0; i < 4; ++i) {
            int j;
            run(limits[i], 0, plain); run(limits[i], 1, conditional);
            assert(plain[0] == 0.0 && conditional[0] == 0.0);
            for (j = 0; j < N; ++j) assert(isfinite(plain[j]) && isfinite(conditional[j]));
            assert(iae(conditional) < iae(plain));
        }
        assert(reference(3.98) == 0.96 && reference(4.0) == 0.32);
        puts("PASS: showcase C99 selftest"); return 0;
    }
    if (argc > 2) { fputs("Usage: pi_showcase [limit|--selftest]\n", stderr); return 2; }
    if (argc == 2) {
        char *end;
        limit = strtod(argv[1], &end);
        if (end == argv[1] || *end != '\0') { fputs("Invalid numeric limit\n", stderr); return 2; }
    }
    if (!isfinite(limit) || limit < 0.45 || limit > 0.90) {
        fputs("limit must be finite and within [0.45, 0.90] p.u.\n", stderr); return 2;
    }
    run(limit, 0, plain); run(limit, 1, conditional);
    puts("time_s,speed_reference_pu,speed_pi_pu,speed_conditional_integration_pu,output_limit_pu");
    for (i = 0; i < N; ++i)
        printf("%.2f,%.2f,%.8f,%.8f,%.2f\n", i*dt, reference(i*dt), plain[i], conditional[i], limit);
    fprintf(stderr,"IAE 4-6 s: plain=%.12f, conditional=%.12f p.u.*s\n",iae(plain),iae(conditional));
    return 0;
}
