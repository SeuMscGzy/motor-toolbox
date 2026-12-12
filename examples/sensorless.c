/* Educational ideal back-EMF inference, NOT a full sensorless observer. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#define PI 3.14159265358979323846
static double wrap(double a){a=fmod(a,2*PI);return a<0?a+2*PI:a;}
/* Known rotation sign is required. Refuse weak/invalid signals; leave output unchanged. */
static int emf_angle(double e_alpha,double e_beta,double minimum,int direction,double *theta) {
    if(!isfinite(e_alpha)||!isfinite(e_beta)||!isfinite(minimum)||minimum<=0||
       (direction!=1&&direction!=-1))return 0;
    double magnitude=hypot(e_alpha,e_beta);
    if(!isfinite(magnitude)||magnitude<minimum)return 0;
    *theta=wrap(atan2(-direction*e_alpha,direction*e_beta)); return 1;
}
static double angle_error(double a,double b){return atan2(sin(a-b),cos(a-b));}
int main(void) {
    for(int sign=-1;sign<=1;sign+=2)for(int k=0;k<360;k++) {
        double truth=k*PI/180,omega=sign*100.0,flux=0.0648;
        double ea=-omega*flux*sin(truth),eb=omega*flux*cos(truth),estimate=-1;
        assert(emf_angle(ea,eb,0.5,sign,&estimate)); assert(fabs(angle_error(estimate,truth))<1e-12);
    }
    double out=123; assert(!emf_angle(0,0,0.5,1,&out)&&out==123);
    assert(!emf_angle(0.1,0.1,0.5,1,&out)); assert(!emf_angle(NAN,1,0.5,1,&out));
    assert(!emf_angle(1,1,0.5,0,&out)); assert(!emf_angle(1,1,0,1,&out));
    assert(emf_angle(0,0.5,0.5,1,&out)); assert(out==0);
    puts("PASS: 720 ideal positive/reverse angle cases, weak/invalid signal refusal, threshold boundary");
    puts("LIMIT: no voltage reconstruction, current derivative, observer, PLL, startup, or hardware validation");
    return 0;
}
