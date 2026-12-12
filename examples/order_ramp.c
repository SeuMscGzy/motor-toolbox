/* C99 reference for the two spectral bins in the synthetic sweep.
 * cc -std=c99 -O2 -Wall -Wextra order_ramp.c -lm -o order_ramp
 * ./order_ramp               (no devices or external data)
 * On a target MCU, reuse the workspace and keep this offline reference
 * outside the fast control ISR. No hardware or DMA handling is demonstrated.
 */
#include <math.h>
#include <stdio.h>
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

int main(void)
{
    puts("mode,rot_at_hz600,fixed_at_hz600,rot_at_order24,fixed_at_order24");
    run(0); run(1); return 0;
}
