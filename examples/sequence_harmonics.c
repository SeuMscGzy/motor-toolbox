/* 离线范例 · 五次负序、七次正序与 dq 六次纹波
 * 4 对极、1500 r/min。对 100 Hz 基波每周期等间隔取 256 点，输出 16 个整周期（4 圈机械转动）。
 * 在 10 A 正弦基波上，叠加 ±1.92 V 方波误差的五、七、十一、十三次分量经过 R-L 绕组后的响应。
 * 复数投影在一个电周期上求峰值。输入须等电角度采样。正阶表示正向旋转，非零阶峰值除以 √2 得相有效值。
 * --swapped 交换测量通道 B、C。--gain 只把 B 路增益改为 0.9。编码器角度保持不变，dq 按记录值重算。
 * 11、13 次随默认组合保留。--fifth / --seventh 只在基波上加入指定的一项。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { N = 256 };
enum { ALL, FIFTH, SEVENTH, SWAPPED, GAIN };
typedef struct { double a, b, c; } ABC;
typedef struct { double x, y; } XY;

static double phase(double theta, int mode) {
    const int h[] = {5, 7, 11, 13};
    double pi = acos(-1.0), i = 10*sin(theta);
    for (int j = 0; j < 4; ++j) {
        if ((mode == FIFTH && h[j] != 5) || (mode == SEVENTH && h[j] != 7)) continue;
        double x = 2*pi*100*h[j]*.001;
        double peak = 4*1.92/(pi*h[j]) / hypot(.24, x);
        i -= peak * sin(h[j]*theta - atan2(x, .24));
    }
    return i;
}

static ABC phases(int k, int mode) {
    double tau = 2*acos(-1.0), a = tau*(k % N)/N;
    ABC i = {phase(a, mode), phase(a-tau/3, mode), phase(a+tau/3, mode)};
    if (mode == SWAPPED) return (ABC){i.a, i.c, i.b};
    if (mode == GAIN) i.b *= .9;
    return i;
}

static XY project(ABC i, double angle) {
    double alpha = (2*i.a - i.b - i.c)/3;
    double beta = (i.b - i.c)/sqrt(3.0);
    double c = cos(angle), s = sin(angle);
    return (XY){alpha*c + beta*s, beta*c - alpha*s};
}

// 一个整周期内对旋转矢量求均值。复矢量幅值无需再乘 2。
static bool component(const ABC rows[N], int order, double *peak) {
    if (!rows || !peak || order <= -N/2 || order >= N/2) return false;
    XY sum = {0};
    for (int k = 0; k < N; ++k) {
        XY z = project(rows[k], order*2*acos(-1.0)*k/N);
        sum.x += z.x;
        sum.y += z.y;
    }
    double value = hypot(sum.x, sum.y)/N;
    if (!isfinite(value)) return false;
    *peak = value;
    return true;
}

static void selftest(void) {
    ABC rows[N];
    for (int k = 0; k < N; ++k) rows[k] = phases(k, ALL);
    double a = 0;
    assert(component(rows, 1, &a) && fabs(a - 10) < 1e-9);
    assert(component(rows, -5, &a) && fabs(a - .155) < .001);
    assert(component(rows, 7, &a) && fabs(a - .079) < .001);
    assert(component(rows, 5, &a) && a < 1e-9);
    assert(component(rows, -7, &a) && a < 1e-9);
    assert(!component(rows, N/2, &a));
    for (int k = 0; k < N; ++k) rows[k] = phases(k, SWAPPED);
    assert(component(rows, 1, &a) && a < 1e-9);
    assert(component(rows, -1, &a) && fabs(a - 10) < 1e-9);
    // B 路少读 1 A 峰值。它在正序上抵消 1/3 A，另引入 1/3 A 负序。
    for (int k = 0; k < N; ++k) rows[k] = phases(k, GAIN);
    assert(component(rows, 1, &a) && fabs(a - 29./3) < 1e-9);
    assert(component(rows, -1, &a) && fabs(a - 1./3) < 1e-9);
    rows[3].c = NAN;
    assert(!component(rows, -5, &a));
}

static int trace(int mode) {
    puts("time_s,ia_A,ib_A,ic_A,theta_e_rad,id_A,iq_A,rpm");
    for (int k = 0; k < 16*N; ++k) {
        double angle = 2*acos(-1.0)*(k % N)/N;
        ABC i = phases(k, mode);
        XY dq = project(i, angle);
        printf("%.12f,%.10f,%.10f,%.10f,%.10f,%.10f,%.10f,1500\n",
               k/(100.0*N), i.a, i.b, i.c, angle, dq.x, dq.y);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS sequence_harmonics C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(ALL);
    if (argc == 2 && strcmp(argv[1], "--fifth") == 0) return trace(FIFTH);
    if (argc == 2 && strcmp(argv[1], "--seventh") == 0) return trace(SEVENTH);
    if (argc == 2 && strcmp(argv[1], "--swapped") == 0) return trace(SWAPPED);
    if (argc == 2 && strcmp(argv[1], "--gain") == 0) return trace(GAIN);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--fifth|--seventh|--swapped|--gain]\n", argv[0]);
    return 2;
}
