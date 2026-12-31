/* 离线范例 · PWM 采样窗口与 ADC 触发计数
 * 输入为同一 PWM 周期内的相对时间，计算单位 ns。触发计数已折算为从周期起点累加的时钟拍。
 * --csv 为逐周期选点，--center 为固定在 25 μs。选点无解时返回失败，不移动开关沿。
 * --edges / --overlap 输出互补逻辑波形，仅用于检验测量算法，不能用作功率级驱动信号。
 * --csv 和 --center 除 time_s 外均为周期内偏移量，单位 μs。loaded_us 独立模拟装载观测。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    int left, right;             // 两个相邻开关沿
    int settling, acquire;       // 建立时间、采样保持电路的采集时长
    int guard, jitter, tick;     // 末端保护、双向触发误差、每拍时长
} Window;

static bool choose(Window w, int *count) {
    if (!count || w.left < 0 || w.right <= w.left || w.right > 10000000
        || w.tick <= 0 || w.tick > w.right || w.settling < 0
        || w.acquire <= 0 || w.guard < 0 || w.jitter < 0
        || w.settling > w.right || w.guard > w.right
        || w.acquire > w.right || w.jitter > w.right) return false;
    int lo = w.left + w.settling + w.jitter;
    int hi = w.right - w.guard - w.jitter - w.acquire;
    if (lo > hi) return false;
    int first = (lo + w.tick - 1) / w.tick, last = hi / w.tick;
    if (first > last) return false;
    // 在可行区间内，取最接近时间中点的整数拍。
    int center = (lo + hi + w.tick) / (2 * w.tick);
    *count = center < first ? first : (center > last ? last : center);
    return true;
}

static void selftest(void) {
    Window w = {2000, 4070, 800, 500, 300, 100, 50};
    int k = 0;
    assert(choose(w, &k) && k == 61);
    w.right = 3800;
    assert(choose(w, &k) && k * w.tick == 2900);
    w.tick = 60;
    assert(!choose(w, &k));  // 物理可行区只剩一点，定时器无法命中
    w.right = 3799;
    assert(!choose(w, &k));
    w.tick = 0;
    assert(!choose(w, &k));
}

static int trace(int fixed) {
    const double tau = 2 * acos(-1.0);
    puts("time_s,edge_us,trigger_us,hold_us,next_edge_us,eoc_us,write_us,target_us,loaded_us");
    for (int k = 0; k < 512; ++k) {
        double a = tau * k / 128;
        int mid = 25000 + (int)floor(2200*sin(a) + 0.5);
        int half = 2300 + (int)floor(800*cos(3*a) + 0.5);
        Window w = {mid - half, mid + half, 800, 500, 300, 100, 50};
        int count = 0;
        if (!choose(w, &count)) return 1;
        int start = fixed ? 25000 : count*w.tick;
        int hold = start + w.acquire, eoc = hold + 900;
        int write = eoc + 18000 + (k % 97 == 42 ? 8000 : 0);
        int load = k % 97 == 42 ? 100000 : 50000;
        printf("%.8f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,50,%.3f\n",
               k / 20000.0, w.left/1e3, start/1e3, hold/1e3, w.right/1e3,
               eoc/1e3, write/1e3, load/1e3);
    }
    return 0;
}

/* Centre crossings at 50% of the 3.3 V swing. All times here are in ns.
 * These are log fixtures, not PWM compare values for a power stage. */
static double pulse(int t, int start, int stop) {
    int d = t - start < stop - t ? t - start : stop - t;
    if (d <= -50) return 0.0;
    if (d >= 50) return 3.3;
    return 3.3 * (d + 50) / 100.0;
}

static int logic_trace(int exception) {
    const int width[] = {20000, 22000, 25000, 27000, 28000, 27000, 25000, 22000};
    puts("time_s,pwm_h_V,pwm_l_V");
    for (int i = 0; i <= 17000; ++i) {
        const int cycle = i / 1000;
        const int t = (i % 1000) * 50;
        const int off = 2025 + width[cycle % 8];
        const int hl = exception && cycle == 8 ? -150 : 1200;
        const int lh = exception && cycle == 11 ? 0 : 800;
        /* L ends shortly after the next period starts. */
        const int previous = exception && cycle == 12 ? 0 : 800;
        double h = pulse(t, 2025, off);
        double l = pulse(t, off + hl, 52025 - lh) + pulse(t, -10000, 2025 - previous);
        printf("%.8f,%.3f,%.3f\n", i * 5e-8, h, l);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS sample_window C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0);
    if (argc == 2 && strcmp(argv[1], "--center") == 0) return trace(1);
    if (argc == 2 && strcmp(argv[1], "--edges") == 0) return logic_trace(0);
    if (argc == 2 && strcmp(argv[1], "--overlap") == 0) return logic_trace(1);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--center|--edges|--overlap]\n", argv[0]);
    return 2;
}
