/* 离线范例 · 双轴电流 PI、前馈解耦与电压矢量限幅
 * PMSM 电角速度固定为 1000 rad/s，幅值不变的 dq 变换，20 kHz 采样。每拍先记录反馈和本拍限幅后的电压，再推进模型。
 * --csv 模拟母线从 48 V 降到 30 V 后恢复。--stiff 保持 48 V，--no-aw 保留跌落并取消积分反算。
 * --steps 保持 48 V，在 10、30、50、70 ms 将 q 轴给定依次切换至 4、−4、4、0 A。
 * 采用平均电压模型，假定本拍 dq 电压恒定，忽略开关纹波、量化、采样延迟和机械动态。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { double d, q; } DQ;
typedef struct { DQ volts; bool limited; } Output;

static const double R = .12, LD = .0009, LQ = .0012, PM = .015;
static const double TS = 1.0 / 20000, WE = 1000;

static bool finite_dq(DQ z) { return isfinite(z.d) && isfinite(z.q); }

static bool regulate(DQ ref, DQ i, double dc, double kaw, DQ *integral, Output *out) {
    if (!integral || !out || !finite_dq(ref) || !finite_dq(i) || !finite_dq(*integral)
        || !isfinite(dc) || dc <= 0 || dc > 1000
        || !isfinite(kaw) || kaw < 0 || kaw*TS >= 1) return false;
    const double wc = 2 * acos(-1.0) * 400;  // 目标极点 rad/s
    DQ e = {ref.d - i.d, ref.q - i.q};
    DQ raw = {
        LD*wc*e.d + integral->d - WE*LQ*i.q,
        LQ*wc*e.q + integral->q + WE*(LD*i.d + PM)
    };
    // SVPWM 线性区内切圆。按同一系数缩放，保持电压矢量方向。
    double limit = dc/sqrt(3.0), mag = hypot(raw.d, raw.q);
    if (!isfinite(mag)) return false;
    double scale = mag > limit ? limit/mag : 1;
    DQ v = {raw.d*scale, raw.q*scale};
    // 积分状态单位 V。反算使用限幅后与请求电压的差，kaw 单位 1/s。
    DQ next = {
        integral->d + TS*(R*wc*e.d + kaw*(v.d - raw.d)),
        integral->q + TS*(R*wc*e.q + kaw*(v.q - raw.q))
    };
    if (!finite_dq(next)) return false;
    *integral = next;
    *out = (Output){v, mag > limit};
    return true;
}

static DQ rate(DQ i, DQ v) {
    return (DQ){(v.d - R*i.d + WE*LQ*i.q)/LD,
                (v.q - R*i.q - WE*(LD*i.d + PM))/LQ};
}

static DQ advance(DQ i, DQ v) {
    DQ a = rate(i, v);
    DQ mid = {i.d + TS*a.d/2, i.q + TS*a.q/2};
    DQ b = rate(mid, v);
    return (DQ){i.d + TS*b.d, i.q + TS*b.q};
}

static void selftest(void) {
    DQ ref = {0, 10}, x = {0, 1.2}, i = ref;
    Output u = {0};
    assert(regulate(ref, i, 48, 500, &x, &u) && !u.limited);
    assert(fabs(u.volts.d + 12) < 1e-10 && fabs(u.volts.q - 16.2) < 1e-10);
    i = advance(i, u.volts);
    assert(fabs(i.d) < 1e-9 && fabs(i.q - 10) < 1e-9);
    assert(regulate(ref, i, 30, 500, &x, &u) && u.limited);
    assert(fabs(hypot(u.volts.d, u.volts.q) - 30/sqrt(3.0)) < 1e-9);
    assert(x.d > 0 && x.q < 1.2);
    DQ old = x;
    assert(!regulate(ref, i, 0, 500, &x, &u));
    assert(!regulate(ref, (DQ){NAN, 0}, 48, 500, &x, &u));
    assert(old.d == x.d && old.q == x.q);
}

typedef enum { SAG, STIFF, NO_AW, STEPS } Mode;

static int trace(Mode mode) {
    DQ i = {0}, x = {0};
    puts("time_s,id_ref_A,id_A,iq_ref_A,iq_A,ud_V,uq_V,udc_V,limited");
    for (int k = 0; k < 2048; ++k) {
        DQ ref = {0, k < 200 ? 0 : 10};
        if (mode == STEPS) {
            static const double levels[] = {0, 4, -4, 4, 0};
            int segment = (k + 200) / 400;
            ref.q = levels[segment < 4 ? segment : 4];
        }
        double dc = (mode == SAG || mode == NO_AW) && k >= 760 && k < 1200 ? 30 : 48;
        Output u;
        if (!regulate(ref, i, dc, mode == NO_AW ? 0 : 500, &x, &u)) return 1;
        printf("%.8f,0,%.10f,%.0f,%.10f,%.10f,%.10f,%.0f,%d\n",
               k*TS, i.d, ref.q, i.q, u.volts.d, u.volts.q, dc, u.limited ? 1 : 0);
        i = advance(i, u.volts);
        if (!finite_dq(i)) return 1;
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS current_dq C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(SAG);
    if (argc == 2 && strcmp(argv[1], "--stiff") == 0) return trace(STIFF);
    if (argc == 2 && strcmp(argv[1], "--no-aw") == 0) return trace(NO_AW);
    if (argc == 2 && strcmp(argv[1], "--steps") == 0) return trace(STEPS);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--stiff|--no-aw|--steps]\n", argv[0]);
    return 2;
}
