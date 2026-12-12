/* Offline coordinate transforms only. No PWM or hardware access. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#define PI 3.14159265358979323846
typedef struct { double a,b,c; } ABC;
typedef struct { double alpha,beta,zero; } AB0;
typedef struct { double d,q; } DQ;
static AB0 clarke(ABC x) {
    AB0 y={(2*x.a-x.b-x.c)/3,(x.b-x.c)/sqrt(3.0),(x.a+x.b+x.c)/3}; return y;
}
static ABC inverse_clarke(AB0 x) {
    ABC y={x.alpha+x.zero,-x.alpha/2+sqrt(3.0)*x.beta/2+x.zero,
        -x.alpha/2-sqrt(3.0)*x.beta/2+x.zero}; return y;
}
static DQ park(AB0 x,double theta) {
    DQ y={cos(theta)*x.alpha+sin(theta)*x.beta,-sin(theta)*x.alpha+cos(theta)*x.beta}; return y;
}
static AB0 inverse_park(DQ x,double theta,double zero) {
    AB0 y={cos(theta)*x.d-sin(theta)*x.q,sin(theta)*x.d+cos(theta)*x.q,zero}; return y;
}
static void near(double a,double b) { assert(fabs(a-b)<1e-10); }
int main(void) {
    ABC balanced={1,-0.5,-0.5}; AB0 ab=clarke(balanced);
    near(ab.alpha,1); near(ab.beta,0); near(ab.zero,0);
    DQ q=park(ab,PI/2); near(q.d,0); near(q.q,-1);
    for(int k=0;k<360;k++) {
        double t=k*PI/180;
        ABC in={cos(t)+0.2,cos(t-2*PI/3)+0.2,cos(t+2*PI/3)+0.2};
        AB0 stationary=clarke(in); DQ dq=park(stationary,t);
        near(dq.d,1); near(dq.q,0); near(stationary.zero,0.2);
        ABC out=inverse_clarke(inverse_park(dq,t,stationary.zero));
        near(out.a,in.a); near(out.b,in.b); near(out.c,in.c);
        near(dq.d*dq.d+dq.q*dq.q,stationary.alpha*stationary.alpha+stationary.beta*stationary.beta);
    }
    puts("PASS: balanced vector, q sign, 360-angle round-trip, zero sequence, norm"); return 0;
}
