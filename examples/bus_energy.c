/* C99. Ideal 48 V source/sink, 0.8 ohm line, no DC link capacitance.
 * The positive DC current direction is into the inverter. The shaft
 * transducer reads torque delivered by the drive to an external load.
 * Pass measured samples to step() in chronological order for integration.
 */
#include <math.h>
#include <stdio.h>
#include <string.h>

#define PI 3.14159265358979323846

typedef struct {
    double t, v, i, rpm, torque;
} Sample;

typedef struct {
    double t, dc, shaft;
    double input, returned, work;
    int ready;
} Meter;

/* Positive area of a linearly interpolated power trace. Split at P = 0. */
static double area(double a, double b, double dt) {
    if (a <= 0 && b <= 0) return 0;
    if (a >= 0 && b >= 0) return (a + b) * dt / 2;
    double high = fmax(a, b);
    return 0.5 * dt * high * (high / fabs(b - a));
}

/* Caller rejects acquisition gaps. Do not bridge independent recordings. */
static int step(Meter *m, Sample x) {
    double p = x.v * x.i;
    double shaft = x.torque * x.rpm * PI / 30;
    if (!isfinite(p) || !isfinite(shaft) || !isfinite(x.t) || x.v < 0)
        return 0;
    Meter next = *m;
    if (m->ready) {
        double dt = x.t - m->t;
        if (!(dt > 0) || !isfinite(dt)) return 0;
        next.input += area(m->dc, p, dt);
        next.returned += area(-m->dc, -p, dt);
        next.work += (m->shaft + shaft) * dt / 2;
        if (!isfinite(next.input) || !isfinite(next.returned) ||
            !isfinite(next.work)) return 0;
    }
    next.t = x.t;
    next.dc = p;
    next.shaft = shaft;
    next.ready = 1;
    *m = next;
    return 1;
}

static Sample profile(int k, int brake_ms) {
    double omega = 0, accel = 0;
    if (k > 100 && k < 900 + brake_ms) {
        int braking = k >= 900;
        int length = braking ? brake_ms : 600;
        int age = k - (braking ? 900 : 100);
        double u = PI * fmin(1.0, (double)age / length);
        double sign = braking ? -1 : 1;
        omega = 30 * PI * (1 - sign * cos(u));
        accel = age < length ? sign * 30000 * PI * PI * sin(u) / length : 0;
    }
    double torque = 0.002 * accel + 0.0008 * omega;
    double loss = 4 + 3 * torque * torque + 0.00024 * omega * omega;
    double p = torque * omega + loss;
    double v = 0.5 * (48 + sqrt(48 * 48 - 4 * 0.8 * p));
    Sample x = {k / 1000.0, v, p / v, omega * 30 / PI, torque};
    return x;
}

static int run(int brake_ms, int write_csv, Meter *m) {
    if (write_csv) puts("time_s,vdc_V,idc_A,rpm,torque_Nm");
    for (int k = 0; k <= 1000 + brake_ms; ++k) {
        Sample x = profile(k, brake_ms);
        if (!step(m, x)) return 0;
        if (write_csv)
            printf("%.3f,%.10f,%.10f,%.10f,%.10f\n",
                   x.t, x.v, x.i, x.rpm, x.torque);
    }
    return 1;
}

static int test(void) {
    Meter m = {0}, fast = {0}, slow = {0};
    Sample a = {0, 40, 1, 0, 0}, b = {3, 40, -2, 0, 0};
    if (!step(&m, a) || !step(&m, b) || step(&m, b)) return 1;
    if (fabs(m.input-20)>1e-10 || fabs(m.returned-80)>1e-10) return 1;
    if (!run(600, 0, &fast) || !run(2200, 0, &slow)) return 1;
    if (fast.returned <= slow.returned || slow.returned < 0 ||
        fast.input - fast.returned < fast.work) return 1;
    printf("PASS bus_energy  recovered_J=%.6f  gentle_J=%.6f\n",
           fast.returned, slow.returned);
    return 0;
}

int main(int argc, char **argv) {
    Meter m = {0};
    if (argc == 2 && !strcmp(argv[1], "--selftest")) return test();
    if (argc == 2 && (!strcmp(argv[1], "--csv") || !strcmp(argv[1], "--gentle")))
        return run(!strcmp(argv[1], "--csv") ? 600 : 2200, 1, &m) ? 0 : 1;
    fputs("usage: bus_energy --csv | --gentle | --selftest\n", stderr);
    return 2;
}
