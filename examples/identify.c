/* C99: streaming R/L least squares, synthetic host-side check. No I/O in the kernel.
 * Regressor current i [A], current derivative di [A/s], voltage v [V].
 */
#include <assert.h>
#include <math.h>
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
int main(void)
{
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
