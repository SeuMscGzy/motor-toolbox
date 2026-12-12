/* Offline DFT reference, not an ISR implementation. Caller owns workspace.
 * t [s], x [input units], output amplitude at interior bins, f [Hz].
 */
#include <assert.h>
#include <math.h>
#include <stddef.h>
#include <stdio.h>
typedef struct { double hz, peak; } Bin;
/* Return number of interior bins; 0 means invalid. Ignore outputs on failure. */
static size_t spectrum(const double *t,const double *x,size_t n,double *scratch,Bin *out,size_t cap)
{
    if (!t||!x||!scratch||!out||n<8||n>1024) return 0;
    const size_t count=(n-1)/2;
    if (cap<count) return 0;
    const double dt=(t[n-1]-t[0])/(n-1), two_pi=2*acos(-1.0);
    if (!isfinite(dt)||dt<=0) return 0;
    double mean=0, sumw=0;
    for(size_t k=0;k<n;++k) {
        if(!isfinite(t[k])||!isfinite(x[k])||
           (k&&fabs((t[k]-t[k-1])-dt)>1e-4*dt)) return 0;
        mean+=x[k]/n;
    }
    for(size_t k=0;k<n;++k) {
        double w=.5-.5*cos(two_pi*k/n);
        scratch[k]=(x[k]-mean)*w;
        sumw+=w;
    }
    for(size_t j=1;j<=count;++j) {
        double re=0,im=0;
        for(size_t k=0;k<n;++k) {
            double theta=two_pi*j*k/n;
            re+=scratch[k]*cos(theta);
            im-=scratch[k]*sin(theta);
        }
        out[j-1]=(Bin){j/(n*dt),2*hypot(re,im)/sumw};
        if(!isfinite(out[j-1].hz)||!isfinite(out[j-1].peak)) return 0;
    }
    return count;
}
int main(void)
{
    enum {N=400};
    static double t[N],x[N],scratch[N];
    static Bin out[N/2];
    for(size_t k=0;k<N;++k){
        t[k]=(double)k/N;
        x[k]=1.2*sin(2*acos(-1.0)*27*t[k])+.35*sin(2*acos(-1.0)*62*t[k]);
    }
    size_t count=spectrum(t,x,N,scratch,out,N/2), best=0;
    if(count!=199) return 1;
    for(size_t k=1;k<count;++k) if(out[k].peak>out[best].peak) best=k;
    assert(fabs(out[best].hz-27)<1e-8 && fabs(out[best].peak-1.2)<1e-7);
    assert(fabs(out[61].hz-62)<1e-8 && fabs(out[61].peak-.35)<1e-7);
    t[1]=t[0];
    assert(spectrum(t,x,N,scratch,out,N/2)==0);
    printf("PASS DFT: main peak %.1f Hz, amplitude %.2f\n",out[best].hz,out[best].peak);
    return 0;
}
