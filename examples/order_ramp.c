/* C99 reference for the two spectral bins in the synthetic sweep.
 * cc -std=c99 -O2 -Wall -Wextra order_ramp.c -lm -o order_ramp
 * ./order_ramp           对照恒速与升速记录中的 24 阶和 600 Hz 分量。
 * ./order_ramp --csv     导出工作台使用的另一组升速记录（含固定 160 Hz 干扰）。
 * ./order_ramp --map     导出每窗 4 圈、步长 1 圈、最高 20 阶的单边峰值。
 * On a target MCU, reuse the workspace and keep this offline reference
 * outside the fast control ISR. No hardware or DMA handling is demonstrated.
 */
#include <math.h>
#include <stdio.h>
#include <string.h>
enum { N=4096 };
static const double tau=6.2831853071795864769;
static double rot[N+1], fixed[N+1], ar[N], af[N];

static double turns(double t,unsigned ramp) { return ramp ? 15*t+10*t*t : 25*t; }

static double peak_bin(const double *x,double step,double frequency)
{
    double re=0,im=0,sum=0;
    for (int i=0;i<N;i++) {
        double w=.5-.5*cos(tau*i/N);
        double a=tau*frequency*step*i;
        re+=w*x[i]*cos(a); im-=w*x[i]*sin(a); sum+=w;
    }
    /* The illustrative frequencies are neither DC nor Nyquist. */
    return 2*hypot(re,im)/sum;
}

static void run(unsigned ramp)
{
    const double dq=25./N, dt=1./N; /* 25 revolutions over a one-second window. */
    int j=0;
    for (int i=0;i<=N;i++) {
        double t=i*dt;
        rot[i]=.72*sin(tau*24*turns(t,ramp));
        fixed[i]=.64*sin(tau*600*t+.61);
    }
    for (int i=0;i<N;i++) {
        double q=i*dq;
        while (j+1<N && turns((j+1)*dt,ramp)<q) ++j;
        double q0=turns(j*dt,ramp), q1=turns((j+1)*dt,ramp);
        double a=(q-q0)/(q1-q0);
        ar[i]=rot[j]+a*(rot[j+1]-rot[j]);
        af[i]=fixed[j]+a*(fixed[j+1]-fixed[j]);
    }
    printf("%s,%.8f,%.8f,%.8f,%.8f\n",ramp?"ramp":"hold",
           peak_bin(rot,dt,600),peak_bin(fixed,dt,600),peak_bin(ar,dq,24),peak_bin(af,dq,24));
}

/* A second run-up matches the 160 Hz example in the measurement desk.
 * Each 4-turn window advances by one turn. Direct DFT here makes the
 * single-sided peak scaling explicit, without an FFT library. */
enum { MAX_GRID = 1024, WIDTH = 4, MAX_ORDER = 20 };
static double angle[N+1], vib[N+1], weighted[MAX_GRID];

static void record(int emit)
{
    if (emit) puts("time_s,vibration[mm/s],speed[rpm],shaft_rev");
    for (int i=0;i<=N;++i) {
        double t=i/2048.0;
        double q=10*t+5*t*t; /* 600 to 1800 rpm in 2 s */
        angle[i]=q;
        vib[i]=.8*cos(tau*q)+.32*cos(2*tau*q)+.25*sin(tau*160*t);
        if (emit)
            printf("%.12f,%.12f,%.12f,%.12f\n",t,vib[i],600+600*t,q);
    }
}

static void order_map(void)
{
    record(0);
    puts("frame,center_rev,mean_abs_rpm,mechanical_order,peak_amplitude");
    for (int frame=0;frame<=40-WIDTH;++frame) {
        int first=0, j, n=64;
        while (first+1<N && angle[first+1]<=frame) ++first;
        double step=angle[first+1]-angle[first];
        while (n<MAX_GRID && n*step<WIDTH) n*=2;
        double mean=0, weight=0;
        j=first;
        for (int i=0;i<n;++i) {
            double q=frame+WIDTH*(double)i/n;
            while (j+1<N && angle[j+1]<q) ++j;
            double r=(q-angle[j])/(angle[j+1]-angle[j]);
            weighted[i]=vib[j]+r*(vib[j+1]-vib[j]);
            mean+=weighted[i]/n;
        }
        for (int i=0;i<n;++i) {
            double w=.5-.5*cos(tau*i/n);
            weighted[i]=(weighted[i]-mean)*w;
            weight+=w;
        }
        /* Inverse of q(t)=10t+5t², used only for this known synthetic ramp. */
        double elapsed=sqrt(1+(frame+WIDTH)/5.0)-sqrt(1+frame/5.0);
        for (int k=1;k<=MAX_ORDER*WIDTH;++k) {
            double re=0, im=0;
            for (int i=0;i<n;++i) {
                double a=tau*k*i/n;
                re+=weighted[i]*cos(a); im-=weighted[i]*sin(a);
            }
            printf("%d,%d,%.9f,%.2f,%.10f\n",frame+1,frame+WIDTH/2,
                   60*WIDTH/elapsed,(double)k/WIDTH,2*hypot(re,im)/weight);
        }
    }
}

int main(int argc,char **argv)
{
    if (argc==2 && strcmp(argv[1],"--csv")==0) {
        record(1); return 0;
    }
    if (argc==2 && strcmp(argv[1],"--map")==0) {
        order_map(); return 0;
    }
    if (argc!=1) {
        fprintf(stderr,"Usage: %s [--csv|--map]\n",argv[0]); return 2;
    }
    puts("mode,rot_at_hz600,fixed_at_hz600,rot_at_order24,fixed_at_order24");
    run(0); run(1); return 0;
}
