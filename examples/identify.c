/* C99: streaming R/L least squares, synthetic host-side check. No I/O in the kernel.
 * Regressor current i [A], current derivative di [A/s], voltage v [V].
 */
#include <assert.h>
#include <math.h>
#include <string.h>
#include <stdio.h>
typedef struct { double ii, jj, ij, iv, jv; } RlFit;
typedef struct { double r_ohm, l_h; } RlResult;

/* Return 0 on bad data; accumulator is not modified on failure. */
static int rl_push(RlFit *q, double i, double di, double v)
{
    if (!q || !isfinite(i) || !isfinite(di) || !isfinite(v)) return 0;
    RlFit n = {q->ii+i*i, q->jj+di*di, q->ij+i*di, q->iv+i*v, q->jv+di*v};
    if (!isfinite(n.ii)||!isfinite(n.jj)||!isfinite(n.ij)||!isfinite(n.iv)||!isfinite(n.jv)) return 0;
    *q = n;
    return 1;
}
static int rl_result(const RlFit *q, RlResult *out)
{
    if (!q || !out || q->ii <= 0 || q->jj <= 0) return 0;
    const double scale = q->ii*q->jj, determinant = scale-q->ij*q->ij;
    if (!isfinite(scale) || !isfinite(determinant) || determinant <= 1e-10*scale) return 0;
    const RlResult candidate = {(q->jj*q->iv-q->ij*q->jv)/determinant,
                               (q->ii*q->jv-q->ij*q->iv)/determinant};
    if (!isfinite(candidate.r_ohm) || !isfinite(candidate.l_h)) return 0;
    *out = candidate;
    return 1;
}
static void sample(double t, double *i, double *di, double *v)
{
    const double w=10*acos(-1.0);
    *i=2*sin(w*t); *di=2*w*cos(w*t); *v=.45* *i+.004* *di;
}
/* Standstill, same branch, clean voltage step sampled every 50 us.
 * Each 7 ms window includes its two endpoints. Voltages are measured terminal
 * values, never current-loop commands. The first test above stays independent. */
enum { COUNT=1401, WINDOW=140, EDGE=200 };
typedef struct { double v, i; } Reading;
static double crossing(const Reading *p, double start, double delta, double f)
{
    for (int j=1; j<COUNT; ++j) {
        double a=(p[j-1].i-start)/delta, b=(p[j].i-start)/delta;
        if (a<f && b>=f) return (j-1+(f-a)/(b-a))/20000.0;
    }
    return NAN;
}

static int step_estimate(const Reading *p, RlResult *out, double *dt)
{
    if (!p || !out || !dt) return 0;
    Reading a={0}, b={0};
    for (int j=0; j<COUNT; ++j) {
        if (!isfinite(p[j].v) || !isfinite(p[j].i)) return 0;
    }
    for (int j=0; j<=WINDOW; ++j) {
        double weight=(j==0 || j==WINDOW ? .5 : 1.)/WINDOW;
        a.i+=p[j].i*weight;             a.v+=p[j].v*weight;
        b.i+=p[COUNT-1-j].i*weight;     b.v+=p[COUNT-1-j].v*weight;
    }
    double di=b.i-a.i, dv=b.v-a.v;
    if (fabs(di)<1e-9 || fabs(dv)<1e-9 || dv*di<=0) return 0;
    double lo=crossing(p,a.i,di,.1), hi=crossing(p,a.i,di,.9);
    if (!isfinite(lo) || !isfinite(hi) || hi-lo<4./20000.) return 0;
    double time_constant=(hi-lo)/log(9.);
    RlResult result={dv/di,(dv/di)*time_constant};
    if (!isfinite(result.r_ohm) || !isfinite(result.l_h) || result.l_h<=0) return 0;
    *out=result;
    *dt=time_constant;
    return 1;
}

/* Deterministic host fixture for comparing the ascending and descending runs. */
static int step_demo(int fall, int estimates)
{
    Reading data[COUNT]={0};
    const double from=fall?2.:1., to=fall?1.:2.;
    double tau=0;
    RlResult result={0};
    if (step_estimate(data,&result,&tau)) return 1;
    for (int j=0;j<COUNT;++j) {
        data[j].v=.5*(j<EDGE?from:to);
        data[j].i=to+(from-to)*exp(-fmax(0.,j-EDGE)/80.);
    }
    if (!step_estimate(data,&result,&tau) || fabs(result.r_ohm-.5)>1e-6 ||
        fabs(result.l_h-.002)>2e-8 || fabs(tau-.004)>4e-8) return 1;
    if (estimates) {
        printf("%s,%.10f,%.10f,%.10f\n",fall?"fall":"rise",result.r_ohm,result.l_h,tau);
    } else {
        puts("time_s,terminal_V,winding_A");
        for (int j=0; j<COUNT; ++j)
            printf("%.8f,%.2f,%.9f\n",j/20000.,data[j].v,data[j].i);
    }
    return 0;
}

/* Coherent open-circuit example. Wye motor, balanced fundamental, p=4.
 * Exactly 0.24 s without duplicating the end point. For non-integer
 * periods use a joint sinusoid fit instead of this single DFT bin. */
typedef struct { double line_rms, psi, kt; } EmfResult;

static int from_line_peak(double peak_v, double rpm, int pairs, EmfResult *out)
{
    if (!out || !isfinite(peak_v) || peak_v<=0 || !isfinite(rpm) || !rpm || pairs<1) return 0;
    const double we=2*acos(-1.)*pairs*fabs(rpm)/60;
    const double psi=peak_v/(sqrt(3.)*we), kt=1.5*pairs*psi;
    if (!(psi>0 && isfinite(psi) && isfinite(kt))) return 0;
    *out=(EmfResult){peak_v/sqrt(2.),psi,kt};
    return 1;
}

static int emf_demo(int rpm, int emit)
{
    enum { N=4800, pairs=4 };
    const double tau=2*acos(-1.), we=tau*pairs*rpm/60, amplitude=sqrt(3.)*we*.030;
    double re=0, im=0;
    if (emit) puts("time_s,emf_ab_V,speed_rpm,shaft_rev");
    for (int k=0; k<N; ++k) {
        const double t=k/20000., turns=rpm*t/60, a=we*t;
        const double v=.35+amplitude*(sin(a+.3)+.06*sin(5*a-.7)+.03*sin(7*a+.2));
        re+=v*cos(a);
        im+=v*sin(a);
        if (emit) printf("%.8f,%.9f,%d,%.10f\n",t,v,rpm,turns);
    }
    EmfResult f={0};
    if (!from_line_peak(2*hypot(re,im)/N,rpm,pairs,&f)) return 1;
    if (!emit) printf("%d,%.8f,%.9f,%.9f\n",rpm,f.line_rms,f.psi,f.kt);
    return fabs(f.psi-.030)>1e-10 || fabs(f.kt-.180)>1e-10;
}

int main(int argc, char **argv)
{
    if (argc==2 && !strcmp(argv[1],"--emf")) return emf_demo(1500,1);
    if (argc==2 && !strcmp(argv[1],"--emf750")) return emf_demo(750,1);
    if (argc==2 && !strcmp(argv[1],"--emf-reverse")) return emf_demo(-750,1);
    if (argc==2 && !strcmp(argv[1],"--flux")) {
        puts("rpm,line_fundamental_rms_V,flux_Wb,kt_Nm_per_A_peak");
        return emf_demo(1500,0) || emf_demo(750,0) || emf_demo(-750,0);
    }
    if (argc==2 && (!strcmp(argv[1],"--step") || !strcmp(argv[1],"--fall")))
        return step_demo(!strcmp(argv[1],"--fall"),0);
    if (argc==2 && !strcmp(argv[1],"--estimates")) {
        puts("direction,R_ohm,L_H,tau_s");
        return step_demo(0,1) || step_demo(1,1);
    }
    if (argc!=1 && !(argc==2 && !strcmp(argv[1],"--selftest"))) return 2;
    if (argc==2 && (step_demo(0,1) || step_demo(1,1))) return 1;
    if (argc==2) {
        EmfResult f;
        if (emf_demo(1500,0) || emf_demo(750,0) || emf_demo(-750,0) ||
            from_line_peak(1.,0.,4,&f) || from_line_peak(1.,750.,0,&f)) return 1;
    }
    RlFit q={0}, degenerate={0};
    RlResult out={0};
    double i, di, v, residual=0;
    for (int k=0;k<600;++k) { sample(.001*k,&i,&di,&v); if (!rl_push(&q,i,di,v)) return 1; }
    if (!rl_result(&q,&out)) return 1;
    assert(fabs(out.r_ohm-.45)<1e-10 && fabs(out.l_h-.004)<1e-10);
    if (!rl_push(&degenerate,1.,0.,.45)) return 1;
    assert(!rl_result(&degenerate,&out) && !rl_push(&q,NAN,1,1));
    for (int k=0;k<300;++k) {
        sample(.007+.0013*k,&i,&di,&v);
        residual=fmax(residual,fabs(v-out.r_ohm*i-out.l_h*di));
    }
    assert(residual<1e-10);
    printf("PASS synthetic fit: R=%.3f ohm, L=%.4f H, residual max=%.3g V\n",out.r_ohm,out.l_h,residual);
    return 0;
}
