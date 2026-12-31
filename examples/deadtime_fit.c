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

static void selftest(void) {
    Pair a = {10000, 22.848, 25.248}, b = {20000, 21.744, 26.352};
    Fit f = {0};
    assert(fit(a, b, 48, &f));
    assert(fabs(half(b)*1e6/(48*b.hz) - 2.4) < 1e-10);
    assert(fabs(f.edge_us - 2.3) < 1e-10 && fabs(f.drop_v - .096) < 1e-10);
    assert(fabs(prediction(f, 48, 15000) - 1.752) < 1e-10);
    assert(!fit(a, a, 48, &f) && !fit(a, b, 0, &f));
    assert(!fit(a, (Pair){20000, 24, 22}, 48, &f));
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
    fprintf(stderr, "Usage: %s [--selftest|--csv|--drift]\n", argv[0]);
    return 2;
}
