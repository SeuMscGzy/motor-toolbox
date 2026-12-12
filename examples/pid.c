/* C99 host example: positional PI/PID with conditional integration.
 * Signals use a consistent user-selected unit. dt and tau are in seconds.
 */
#include <assert.h>
#include <math.h>
#include <stdio.h>

typedef struct { double kp, ki, kd, dt, tau, lo, hi; } PidCfg;
typedef struct { double i, dx, last_y; int ready; } Pid;

static int pid_step(Pid *s, PidCfg c, double ref, double y, double *out)
{
    if (!s || !out || !isfinite(ref) || !isfinite(y) ||
        !isfinite(c.kp)||!isfinite(c.ki)||!isfinite(c.kd)||
        !isfinite(c.dt)||!isfinite(c.tau)||!isfinite(c.lo)||!isfinite(c.hi)||
        !(c.dt>0 && c.tau>=0 && c.hi>c.lo && c.ki>=0)) return 0;
    const double e=ref-y, a=c.dt/(c.dt+c.tau);
    const double rate=s->ready ? (y-s->last_y)/c.dt : 0.0;
    const double deriv=s->dx+a*(rate-s->dx);
    const double candidate=s->i+c.ki*c.dt*e;
    double u=c.kp*e+candidate-c.kd*deriv, i=candidate;
    if (!isfinite(candidate)||!isfinite(deriv)||!isfinite(u)) return 0;
    if ((u>c.hi && e>0) || (u<c.lo && e<0)) {
        i=s->i;
        u=c.kp*e+i-c.kd*deriv;
    }
    if (!isfinite(u)) return 0;
    *out=fmin(c.hi,fmax(c.lo,u));
    *s=(Pid){i,deriv,y,1};
    return 1;
}

int main(void)
{
    Pid s={0}; const PidCfg c={2,1,.2,.001,.01,-1,1};
    double u;
    assert(pid_step(&s,c,.1,0,&u) && fabs(u-.2001)<1e-12);
    s=(Pid){0};
    for(int k=0;k<1000;k++) assert(pid_step(&s,c,5,0,&u) && u==1);
    assert(s.i==0 && pid_step(&s,c,0,0,&u) && u==0);
    assert(pid_step(&s,c,-5,0,&u) && u==-1);
    assert(!pid_step(&s,c,NAN,0,&u) && u==-1);
    Pid d={0}; PidCfg d_only={0,0,.2,.001,.01,-1,1};
    assert(pid_step(&d,d_only,0,0,&u) && u==0);
    assert(pid_step(&d,d_only,1,0,&u) && u==0);
    assert(pid_step(&d,d_only,1,.01,&u) && u<0);
    puts("PASS PID: signed saturation, recovery, NaN refusal, no setpoint kick");
    return 0;
}
