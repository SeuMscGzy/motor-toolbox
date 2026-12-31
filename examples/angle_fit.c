/* 离线范例 · 正反转记录中的零位偏差与角度延迟
 * 同一时刻的独立参考电角度减去待测电角度，单位为度。转速是有符号的机械 r/min。
 * 仅选取稳速段，所有样本等权。粗零位附近的剩余角差须落在 ±90° 内且没有整周错位。
 * 合成记录包含 ±3000 和 ±1500 r/min 四段，输出各段原始角差和拟合后的残差。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { double rpm, ref, encoder; } Point;
typedef struct { double offset_deg, delay_us; } Result;

static double wrap(double deg) {
    double r = fmod(deg, 360);
    if (r >= 180) r -= 360;
    if (r < -180) r += 360;
    return r;
}

static bool estimate(const Point *rows, size_t n, int pairs, double coarse, Result *out) {
    if (!rows || n < 2 || !out || pairs < 1 || pairs > 1000
        || !isfinite(coarse) || fabs(coarse) > 360) return false;
    double mx = 0, my = 0, xx = 0, xy = 0;
    bool forward = false, reverse = false;
    for (size_t k = 0; k < n; ++k) {
        Point p = rows[k];
        double x = p.rpm;
        if (!isfinite(x) || fabs(x) > 1e6 || !isfinite(p.ref)
            || !isfinite(p.encoder) || fabs(p.ref) > 360 || fabs(p.encoder) > 360)
            return false;
        double y = wrap(p.ref - p.encoder - coarse);
        if (fabs(y) >= 90) return false;
        forward |= x > 0;
        reverse |= x < 0;
        double dx = x - mx;
        mx += dx / (k + 1);
        my += (y - my) / (k + 1);
        xx += dx * (x - mx);
        xy += dx * (y - my);
    }
    if (!forward || !reverse || xx / n < 1) return false;
    double slope = xy/xx;   // 电角度 (°) / (r/min)
    *out = (Result){wrap(coarse + my - slope*mx), slope*1e6 / (6*pairs)};
    return true;
}

static void selftest(void) {
    Point a[] = {{3000, 1, 356.4}, {-3000, 359, 1.6}};
    Result f = {0};
    assert(estimate(a, 2, 4, 0, &f));
    assert(fabs(f.offset_deg - 1) < 1e-8 && fabs(f.delay_us - 50) < 1e-8);
    a[1].rpm = 1500;
    assert(!estimate(a, 2, 4, 0, &f));
    a[1].rpm = -3000;
    assert(!estimate(a, 2, 4, 180, &f));
    a[1].encoder = NAN;
    assert(!estimate(a, 2, 4, 0, &f));
}

static int trace(void) {
    const double speeds[] = {3000, -3000, 1500, -1500};
    const double tau = 2*acos(-1.0);
    Point rows[800];
    for (int k = 0; k < 800; ++k) {
        int j = k % 200;
        double n = speeds[k/200], ref = wrap(6*4*n*j/10000);
        double delta = 1 + 6*4*n*50e-6 + .15*sin(tau*j/20);
        rows[k] = (Point){n, ref, wrap(ref-delta)};
    }
    Result f;
    if (!estimate(rows, 800, 4, 0, &f)) return 1;
    puts("time_s,rpm,ref_deg,encoder_deg,delta_deg,fit_deg,residual_deg,offset_deg,delay_us");
    for (int k = 0; k < 800; ++k) {
        Point p = rows[k];
        double t = k/200 + (k%200)/10000.0;  // 稳速段之间留空，未记录加减速
        double delta = wrap(p.ref - p.encoder);
        double fit = wrap(f.offset_deg + 6*4*p.rpm*f.delay_us*1e-6);
        printf("%.7f,%.0f,%.8f,%.8f,%.8f,%.8f,%.8f,%.8f,%.8f\n",
               t, p.rpm, p.ref, p.encoder, delta, fit, wrap(delta-fit),
               f.offset_deg, f.delay_us);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS angle_fit C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace();
    fprintf(stderr, "Usage: %s [--selftest|--csv]\n", argv[0]);
    return 2;
}
