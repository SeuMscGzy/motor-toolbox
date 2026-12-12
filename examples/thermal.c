/* C99 one-node thermal illustration. T and Ta [deg C], loss [W],
 * Rth [K/W], Cth [J/K], dt [s]. Not a protection-grade model.
 */
#include <assert.h>
#include <math.h>
#include <stdio.h>
static int thermal_step(double t,double ta,double loss,double r,double c,double dt,double *next)
{
    if(!next||!isfinite(t)||!isfinite(ta)||!isfinite(loss)||!isfinite(r)||
       !isfinite(c)||!isfinite(dt)||r<=0||c<=0||dt<=0||loss<0) return 0;
    double tau=r*c, final=ta+loss*r;
    if(!isfinite(tau)||tau<=0||!isfinite(final)) return 0;
    double y=final+(t-final)*exp(-dt/tau);
    if(!isfinite(y)) return 0;
    *next=y;
    return 1;
}
int main(void)
{
    const double ta=25.,r=.8,c=180.,loss=30.;
    double t=ta,cool=0.;
    for(int k=0;k<1440;++k) if(!thermal_step(t,ta,loss,r,c,1.,&t)) return 1;
    if(!thermal_step(t,ta,0,r,c,120.,&cool)) return 1;
    assert(fabs(t-(ta+loss*r))<.002 && ta<cool && cool<t);
    double hold=cool;
    assert(!thermal_step(t,ta,0,r,0,120.,&cool) && hold==cool);
    printf("PASS thermal RC: near steady %.2f deg C, after cooling %.2f deg C\n",t,cool);
    return 0;
}
