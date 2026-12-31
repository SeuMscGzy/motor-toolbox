/* 离线范例 · 三相电流采样的零偏与增益标定
 * 以独立的零电流记录估计偏置和噪声，再由 ±I 两个参考点辨认每通道极性。
 * 本例使用 12 位 ADC，码值 0 和 4095 视为削顶。噪声与对称性阈值仅用于此合成数据。
 * --zero 导出零电流记录，--raw 导出运行码值，--csv 同时给出标定后的安培值。
 * 每路分别用 ±5 A 参考点。三相的负向、正向 ADC 均值由 mid ∓ 5×gain 生成。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    double offset, noise_rms, codes_per_a;
} Calibration;

static bool valid_code(double code) {
    return isfinite(code) && code > 0 && code < 4095;
}

static bool fit(const double *zero, size_t n, double minus, double plus,
                double ref_a, Calibration *out) {
    if (!zero || !out || n < 16 || !valid_code(minus) || !valid_code(plus)
        || !isfinite(ref_a) || ref_a <= 0 || ref_a > 1000) return false;

    double mean = 0, m2 = 0;
    for (size_t k = 0; k < n; ++k) {
        if (!valid_code(zero[k])) return false;
        double delta = zero[k] - mean;
        mean += delta / (k + 1);
        m2 += delta * (zero[k] - mean);
    }
    double noise = sqrt(m2 / (n - 1));
    double gain = (plus - minus) / (2 * ref_a);
    if (!isfinite(gain) || fabs(plus - minus) < 32 || noise > 2
        || fabs((plus + minus) / 2 - mean) > 4) return false;
    *out = (Calibration){mean, noise, gain};
    return true;
}

static bool convert(Calibration cal, double raw, double *amps) {
    if (!amps || !valid_code(raw) || !valid_code(cal.offset)
        || !isfinite(cal.codes_per_a) || cal.codes_per_a == 0) return false;
    double value = (raw - cal.offset) / cal.codes_per_a;
    if (!isfinite(value)) return false;
    *amps = value;
    return true;
}

static void selftest(void) {
    double z[16] = {0};
    for (int k = 0; k < 16; ++k) z[k] = 2010 + (k % 2 ? 1 : -1);
    Calibration c = {0};
    double i = 0;
    assert(fit(z, 16, 2210, 1810, 2, &c));
    assert(c.offset == 2010 && fabs(c.noise_rms - sqrt(16.0/15)) < 1e-9);
    assert(convert(c, 1910, &i) && fabs(i - 1) < 1e-9);
    assert(!convert(c, 4095, &i) && !convert(c, NAN, &i));
    assert(!fit(z, 16, 2210, 1810, 0, &c));
    assert(!fit(z, 16, 2011, 2009, 2, &c));
    assert(!fit(z, 16, 2210, 1820, 2, &c));
    z[0] = 0;
    assert(!fit(z, 16, 2210, 1810, 2, &c));
}

static int trace(bool zero_only, bool raw_only) {
    const int mid[] = {2051, 2036, 2043}, gain[] = {91, -94, 88};
    const double tau = 2 * acos(-1.0);
    Calibration cal[3];
    for (int p = 0; p < 3; ++p) {
        double z[48];
        for (int k = 0; k < 48; ++k) z[k] = mid[p] + k % 3 - 1;
        if (!fit(z, 48, mid[p] - 5*gain[p], mid[p] + 5*gain[p], 5, &cal[p]))
            return 1;
    }
    if (zero_only) {
        puts("time_s,raw_a,raw_b,raw_c");
        for (int k = 0; k < 48; ++k)
            printf("%.7f,%d,%d,%d\n", k/10000.0, mid[0]+k%3-1,
                   mid[1]+(k+1)%3-1, mid[2]+(k+2)%3-1);
        return 0;
    }
    puts(raw_only ? "time_s,raw_a,raw_b,raw_c" :
         "time_s,ia_A,ib_A,ic_A,raw_a,raw_b,raw_c,theta_e_rad,rpm");
    for (int k = 0; k < 1000; ++k) {
        // 4 对极，750 r/min。B 相采样链的极性与另两相相反。
        double t = k / 10000.0, angle = tau * (k % 200) / 200;
        double raw[3], amps[3];
        for (int p = 0; p < 3; ++p) {
            double phase = -6 * sin(angle - p*tau/3);
            raw[p] = floor(mid[p] + gain[p]*phase + 0.5);
            if (!convert(cal[p], raw[p], &amps[p])) return 1;
        }
        if (raw_only) {
            printf("%.7f,%.0f,%.0f,%.0f\n", t, raw[0], raw[1], raw[2]);
            continue;
        }
        printf("%.7f,%.9f,%.9f,%.9f,%.0f,%.0f,%.0f,%.10f,750\n",
               t, amps[0], amps[1], amps[2], raw[0], raw[1], raw[2], angle);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS adc_cal C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(false, false);
    if (argc == 2 && strcmp(argv[1], "--zero") == 0)
        return trace(true, false);
    if (argc == 2 && strcmp(argv[1], "--raw") == 0)
        return trace(false, true);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--zero|--raw]\n", argv[0]);
    return 2;
}
