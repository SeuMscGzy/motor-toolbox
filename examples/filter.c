/* Offline low-pass and eight-interval angle-speed example. */
#include <assert.h>
#include <math.h>
#include <float.h>
#include <string.h>
#include <stdio.h>
#define PI 3.14159265358979323846
#define N 8
typedef struct { double delta[N],dt[N],sum_delta,sum_dt,last; int used,pos,has_last; } SpeedWindow;
static double wrap(double a) { a=fmod(a,2*PI); return a<0?a+2*PI:a; }
static double wrapped_increment(double now,double last) {
    double d=now-last; if(d>PI)d-=2*PI; else if(d< -PI)d+=2*PI; return d;
}
/* Returns 1 only once eight valid intervals are present. Invalid inputs reset history. */
static int speed_push(SpeedWindow *s,double angle,double dt,double *speed) {
    if(!isfinite(angle)||angle<0||angle>=2*PI||!isfinite(dt)||dt<=0) {
        *s=(SpeedWindow){0}; return 0;
    }
    if(!s->has_last) { s->last=angle; s->has_last=1; return 0; }
    double d=wrapped_increment(angle,s->last);
    /* Near a represented half-turn the shortest direction is ambiguous. */
    if(fabs(fabs(d)-PI)<=8*DBL_EPSILON*PI) { *s=(SpeedWindow){0}; return 0; }
    s->last=angle;
    if(s->used==N) { s->sum_delta-=s->delta[s->pos]; s->sum_dt-=s->dt[s->pos]; }
    else s->used++;
    s->delta[s->pos]=d; s->dt[s->pos]=dt; s->sum_delta+=d; s->sum_dt+=dt;
    s->pos=(s->pos+1)%N;
    if(s->used<N)return 0;
    const double estimate=s->sum_delta/s->sum_dt;
    if(!(s->sum_dt>0)||!isfinite(s->sum_dt)||!isfinite(estimate)) { *s=(SpeedWindow){0}; return 0; }
    *speed=estimate; return 1;
}
static int lowpass(double input,double dt,double tau,double *state) {
    if(!isfinite(input)||!isfinite(*state)||!isfinite(dt)||dt<=0||!isfinite(tau)||tau<0)return 0;
    double alpha=dt/(tau+dt); *state+=alpha*(input-*state); return 1;
}
static void replay_step(void) {
    double y=0;
    puts("time_ms,input,filtered,error");
    for(int k=1;k<=5;k++){
        if(!lowpass(1,.010,.100,&y))return;
        printf("%d,1,%.12f,%.12f\n",10*k,y,1-y);
    }
}

static void replay_window(void) {
    const double acceleration=200000, omega0=800, angle0=6.27;
    SpeedWindow s={0}; double t=0, times[17]={0}, est=0;
    speed_push(&s,angle0,50e-6,&est);
    puts("sample,start_us,end_us,window_speed_rad_s,midpoint_rad_s,endpoint_rad_s");
    for(int k=1;k<=16;k++) {
        const double dt=(k%2?45:55)*1e-6;
        t+=dt; times[k]=t;
        if(speed_push(&s,wrap(angle0+omega0*t+.5*acceleration*t*t),dt,&est)){
            const double start=times[k-8],mid=omega0+acceleration*(start+t)/2,end=omega0+acceleration*t;
            assert(fabs(est-mid)<1e-8);
            printf("%d,%.6f,%.6f,%.9f,%.9f,%.9f\n",k+1,start*1e6,t*1e6,est,mid,end);
        }
    }
}
int main(int argc,char **argv) {
    if(argc==2&&strcmp(argv[1],"--step")==0){replay_step();return 0;}
    if(argc==2&&strcmp(argv[1],"--window")==0){replay_window();return 0;}
    if(argc!=1){fprintf(stderr,"Usage: %s [--step|--window]\n",argv[0]);return 2;}
    double y=0; assert(lowpass(1,0.001,0.01,&y)); assert(fabs(y-1.0/11)<1e-12);
    for(int i=0;i<200;i++){double old=y; assert(lowpass(1,0.001,0.01,&y));assert(y>=old&&y<=1);}
    assert(y>0.999999); assert(!lowpass(1,0,0.01,&y));
    assert(lowpass(3,0.001,0,&y)&&y==3);
    for(int sign=-1;sign<=1;sign+=2) {
        SpeedWindow s={0}; double angle=6.27,est=0,omega=sign*800.0;
        assert(!speed_push(&s,angle,0.00005,&est));
        for(int k=0;k<100;k++) {
            double dt=(k%2?55:45)*1e-6; angle=wrap(angle+omega*dt);
            int ready=speed_push(&s,angle,dt,&est);
            if(k<7)assert(!ready); else {assert(ready);assert(fabs(est-omega)<1e-8);}
        }
        assert(!speed_push(&s,NAN,0.00005,&est)); assert(!s.has_last);
    }
    for(int sign=-1;sign<=1;sign+=2){
        SpeedWindow s={0};double speed=123;
        assert(!speed_push(&s,sign>0?0:PI,50e-6,&speed));
        assert(!speed_push(&s,sign>0?PI:0,50e-6,&speed));
        assert(!s.has_last && speed==123);
        assert(!speed_push(&s,.1,50e-6,&speed) && s.has_last);
    }
    puts("PASS: LPF response/validation, forward/reverse wrap, variable dt, eight-interval startup/reset");
    return 0;
}
