/* 离线范例 · 分段正弦扫频与电流闭环频响
 * 每拍先取得反馈，再更新一阶模型。每个频点采 12 周期，跳过前 4 周期。
 * --clipped 只在 800 Hz 模拟限幅。不连接硬件，不产生驱动信号。
 * 整周期投影适用于本例固定时钟与共同频率，反馈与给定须使用同一单位。
 */
#include <math.h>
#include <stdio.h>
#include <string.h>

enum { FS = 20000, CYCLES = 12, SKIP = 4 };
static const double TAU = 6.28318530717958647693;
static const int periods[] = {800,500,320,200,125,80,64,50,40,32,25,20,16,13,10,8};
typedef struct { double re, im; } Phasor;
typedef struct { Phasor cmd, fb; int limited; } Meter;

/* 整周期上直流项的投影为零。两路相量使用同一时钟，归一化因子在相除时消掉。 */
static void accumulate(Meter *m, double cmd, double fb, int limited, double angle) {
    const double c = cos(angle), s = -sin(angle);
    m->cmd.re += cmd*c;
    m->cmd.im += cmd*s;
    m->fb.re += fb*c;
    m->fb.im += fb*s;
    m->limited |= limited;
}

static int estimate(const Meter *m, int points, double *gain, double *phase) {
    const Phasor x=m->cmd, y=m->fb;
    const double ref=hypot(x.re, x.im), out=hypot(y.re, y.im);
    if (m->limited || points<=0 || fmin(ref, out)/points < 1e-10) return 0;
    *gain = 20*log10(out/ref);
    /* 反馈乘以给定的共轭，避免两个主值相减后多出一整圈。 */
    *phase = atan2(y.im*x.re-y.re*x.im, y.re*x.re+y.im*x.im)*360/TAU;
    return isfinite(*gain) && isfinite(*phase);
}

static int sweep(int clipped, int print_rows, int response) {
    const double a=exp(-TAU*800/FS);
    int tick=0;
    double fb=4;
    if (print_rows) puts("time_s,tone_Hz,iq_ref_A,iq_A,limited");
    if (response) puts("tone_Hz,gain_dB,phase_deg");
    for (size_t j=0; j<sizeof periods/sizeof periods[0]; ++j) {
        const int p=periods[j];
        const double f=(double)FS/p, w=TAU/p;
        Meter m={0};
        for (int k=0; k<p*CYCLES; ++k,++tick) {
            const double angle=TAU*(k%p)/p;
            const double u=4+0.5*sin(angle);
            const double applied=(clipped && p==25) ? fmax(3.72, fmin(4.28,u)) : u;
            const int limited=(u!=applied);
            if (print_rows) printf("%.8f,%.10f,%.10f,%.10f,%d\n",(double)tick/FS,f,u,fb,limited);
            if (k>=SKIP*p) accumulate(&m, u, fb, limited, angle);
            fb=a*fb+(1-a)*applied;
        }
        double gain=0, phase=0;
        int valid=estimate(&m, (CYCLES-SKIP)*p, &gain, &phase);
        if (clipped && p==25) {
            if (valid) return 0;
            continue;
        }
        /* 独立校验离散传递函数 H(z)=(1-a)/(z-a) 的模和相角。 */
        const double re=cos(w)-a, im=sin(w);
        const double expected_db=20*log10((1-a)/hypot(re, im));
        const double expected_deg=-atan2(im,re)*360/TAU;
        if (!valid || fabs(gain-expected_db)>0.001 || fabs(phase-expected_deg)>0.01) return 0;
        if (response) printf("%.10f,%.10f,%.10f\n",f,gain,phase);
    }
    return 1;
}

int main(int argc, char **argv) {
    if (argc==2) {
        const char *arg=argv[1];
        if (!strcmp(arg,"--selftest")) {
            if (!sweep(0,0,0) || !sweep(1,0,0)) return 1;
            puts("PASS sine_sweep: 16 tones, complex response and clipping flag");
            return 0;
        }
        if (!strcmp(arg,"--csv")) return !sweep(0,1,0);
        if (!strcmp(arg,"--clipped")) return !sweep(1,1,0);
        if (!strcmp(arg,"--response")) return !sweep(0,0,1);
    }
    fputs("usage: sine_sweep --csv | --clipped | --response | --selftest\n",stderr);
    return 2;
}
