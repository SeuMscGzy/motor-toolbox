/* C99 IPMSM steady-state check; no current-reference search or MCU I/O. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
typedef struct { double rs_ohm, ld_h, lq_h, flux_vs; } Motor;
typedef struct { double current_a, voltage_v; } Margins;
/* omega [electrical rad/s], use compatible peak dq units [A], [V]. */
static int assess(Motor m,double omega,double id,double iq,double imax,double vmax,Margins *out)
{
    const double p[]={m.rs_ohm,m.ld_h,m.lq_h,m.flux_vs,imax,vmax};
    for(size_t i=0;i<sizeof p/sizeof *p;++i) if(!isfinite(p[i])||p[i]<=0) return 0;
    if(!out||!isfinite(omega)||!isfinite(id)||!isfinite(iq)) return 0;
    double ud=m.rs_ohm*id-omega*m.lq_h*iq;
    double uq=m.rs_ohm*iq+omega*(m.ld_h*id+m.flux_vs);
    Margins q={imax-hypot(id,iq),vmax-hypot(ud,uq)};
    if(!isfinite(q.current_a)||!isfinite(q.voltage_v)) return 0;
    *out=q;
    return 1;
}
int main(void)
{
    Motor m={.12,.0012,.0017,.065};
    const double sp[]={300.,1300.,1300.},id[]={0.,0.,-20.};
    const char *name[]={"low speed","high speed","illustrative candidate"};
    for(int k=0;k<3;++k){
        Margins out;
        if(!assess(m,sp[k],id[k],15.,45.,80.,&out)) return 1;
        assert(out.current_a>0 && ((out.voltage_v>0)==(k!=1)));
        printf("%s: current margin=%.1f A, voltage margin=%.1f V\n",name[k],out.current_a,out.voltage_v);
    }
    return 0;
}
