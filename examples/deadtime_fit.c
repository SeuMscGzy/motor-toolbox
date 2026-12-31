/* 离线范例 · 正反向极点电压与等效死区测算
 * 同一母线、占空比、温度及电流幅值下，配对正负电流对应的极点电压周期均值。频率单位 Hz。
 * 以 10 和 20 kHz 拟合，15 kHz 留作检验。--drift 在检验点额外引入 0.12 V 半差。
 * 每行代表一组配对均值，时间为记录时刻。估计结果仅描述电压误差，不能替代门极互锁时间。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { double hz, positive, negative; } Pair;
typedef struct { double edge_us, drop_v; } Fit;

static double half(Pair p) { return (p.negative - p.positive) / 2; }

static bool valid(Pair p, double dc) {
    return isfinite(dc) && dc > 0 && dc <= 1e4
        && p.hz >= 1 && p.hz <= 1e7
        && p.positive >= 0 && p.positive < p.negative && p.negative <= dc;
}

static bool fit(Pair low, Pair high, double dc, Fit *out) {
    if (!out || !valid(low, dc) || !valid(high, dc)
        || high.hz - low.hz < 1) return false;
    double slope = (half(high) - half(low)) / (high.hz - low.hz);
    double edge = slope*1e6/dc;
    if (!isfinite(edge) || edge < 0 || edge*high.hz >= 1e6) return false;
    *out = (Fit){edge, half(low) - slope*low.hz};
    return true;
}

static double prediction(Fit f, double dc, double hz) {
    return f.drop_v + dc*hz*f.edge_us*1e-6;
}

/* Host-only comparison of commands, with one row per PWM period.
 * Positive i flows from the leg to the winding. The caller supplies
 * the permitted duty interval. This never changes gate dead time. */
typedef struct { double requested, written, hard; } Duty;

static bool compensate(double base, double i, double band, double loss_pu,
                       double floor_pu, double ceiling_pu, Duty *out) {
    if (!out || !isfinite(i) || !(band > 0 && isfinite(band)) ||
        !(loss_pu >= 0 && loss_pu < 1) ||
        !(0 <= floor_pu && floor_pu < ceiling_pu && ceiling_pu <= 1) ||
        !(base >= 0 && base <= 1)) return false;
    double gain = fmin(1., fmax(-1., i/band));
    double request = base + loss_pu*gain;
    *out = (Duty){request, fmin(ceiling_pu, fmax(floor_pu, request)),
                  base + loss_pu*((i>0)-(i<0))};
    return true;
}

static int duty_trace(int inverted) {
    Pair a={10000,22.848,25.248}, b={20000,21.744,26.352};
    const double dc=48, hz=20000, period_us=1e6/hz, tau=2*acos(-1.);
    Fit f;
    if (!fit(a,b,dc,&f)) return 1;
    const double loss=prediction(f,dc,hz)/dc;
    puts("time_s,ia_used_A,duty_base_pu,duty_request_pu,duty_loaded_pu,duty_hard_pu,requested_us,written_us,unapplied_V,limited");
    for (int k=0;k<800;k++) {
        const double x=tau*(k%200)/200;
        const double current=5*sin(x)+.08*cos(40*x), base=.5+.42*sin(x);
        Duty d;
        /* --inverted injects a software sign error into the command only. */
        if (!compensate(base,inverted?-current:current,.5,loss,.06,.94,&d)) return 1;
        printf("%.8f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%d\n",
               k/hz,current,base,d.requested,d.written,d.hard,
               (d.requested-base)*period_us,(d.written-base)*period_us,
               (d.requested-d.written)*dc,d.requested!=d.written);
    }
    return 0;
}

static void selftest(void) {
    Pair a = {10000, 22.848, 25.248}, b = {20000, 21.744, 26.352};
    Fit f = {0};
    assert(fit(a, b, 48, &f));
    assert(fabs(half(b)*1e6/(48*b.hz) - 2.4) < 1e-10);
    assert(fabs(f.edge_us - 2.3) < 1e-10 && fabs(f.drop_v - .096) < 1e-10);
    assert(fabs(prediction(f, 48, 15000) - 1.752) < 1e-10);
    assert(!fit(a, a, 48, &f) && !fit(a, b, 0, &f));
    assert(!fit(a, (Pair){20000, 24, 22}, 48, &f));
    Duty d;
    assert(compensate(.5,.08,.5,.048,.06,.94,&d));
    assert(fabs(d.requested-.50768)<1e-10 && fabs(d.hard-.548)<1e-10);
    assert(compensate(.92,5,.5,.048,.06,.94,&d));
    assert(fabs(d.requested-.968)<1e-10 && d.written==.94);
    assert(!compensate(.5,NAN,.5,.048,.06,.94,&d));
    assert(!compensate(.5,0,0,.048,.06,.94,&d));
    assert(!compensate(.5,0,.5,.048,.95,.94,&d));
    b.positive = NAN;
    assert(!fit(a, b, 48, &f));
}

static int trace(int drift) {
    const double dc = 48, hz[] = {10000, 15000, 20000};
    const double voltage[] = {1.2, 1.752, 2.304};
    const double tau = 2 * acos(-1.0);
    puts("time_s,pwm_Hz,positive_V,negative_V,half_V,equivalent_us,edge_us,drop_V,residual_V");
    for (int k = 0; k < 80; ++k) {
        Pair p[3];
        for (int j = 0; j < 3; ++j) {
            double common = 24.048 + .01*sin(tau*k/20);
            double err = voltage[j] + .006*sin(tau*(k + 3*j)/16);
            if (j == 1 && drift) err += .12;
            p[j] = (Pair){hz[j], common - err, common + err};
        }
        Fit f;
        if (!fit(p[0], p[2], dc, &f) || !valid(p[1], dc)) return 1;
        for (int j = 0; j < 3; ++j) {
            double e = half(p[j]), equiv = e*1e6/(dc*hz[j]);
            printf("%.2f,%.0f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f\n",
                   (3*k+j)*.5, hz[j], p[j].positive, p[j].negative, e, equiv,
                   f.edge_us, f.drop_v, e - prediction(f, dc, hz[j]));
        }
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS deadtime_fit C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0);
    if (argc == 2 && strcmp(argv[1], "--drift") == 0) return trace(1);
    if (argc == 2 && strcmp(argv[1], "--compensate") == 0) return duty_trace(0);
    if (argc == 2 && strcmp(argv[1], "--inverted") == 0) return duty_trace(1);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--drift|--compensate|--inverted]\n", argv[0]);
    return 2;
}
