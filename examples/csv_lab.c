/* Offline strict CSV subset: exactly time_s,reference,measurement, no quoting.
 * No acquisition or automatic repair. Compare tracking with the step workbench. */
#include <assert.h>
#include <errno.h>
#include <math.h>
#include <float.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define MAX_ROWS 100000U
typedef struct { double t,r,y; } Row;
typedef struct {
    double initial,peak,peak_time,level[2],at[2],rise,overshoot,width,entry,hold,settling,confirm;
    size_t inside;
    int past[2], no_middle;
    const char *status;
} Tracking;
typedef struct {
    size_t count,step;
    double target,amplitude,overshoot,iae,final_error;
    Tracking tracking;
} Metrics;
static int read_csv(FILE *f, Row *rows, size_t *count)
{
    char line[512]; size_t n=0U;
    if(!fgets(line,sizeof(line),f)) return 0;
    line[strcspn(line,"\r\n")]='\0';
    if(strcmp(line,"time_s,reference,measurement")!=0) return 0;
    while(fgets(line,sizeof(line),f)) {
        double v[3]; char *p=line,*end; unsigned k;
        if(!strchr(line,'\n') && !feof(f)) return 0; /* 长行拒绝。 */
        if(n==MAX_ROWS) return 0;
        for(k=0U;k<3U;k++) {
            errno=0; v[k]=strtod(p,&end);
            if(end==p || errno==ERANGE || !isfinite(v[k])) return 0;
            if(k<2U) { if(*end!=',') return 0; p=end+1; }
            else { if(*end=='\r') end++; if(*end=='\n') end++; if(*end!='\0') return 0; }
        }
        if(n && !(v[0]>rows[n-1U].t)) return 0;
        rows[n].t=v[0]; rows[n].r=v[1]; rows[n].y=v[2]; n++;
    }
    if(ferror(f) || n<4U) return 0;
    *count=n; return 1;
}
static int ascending(const void *l,const void *r)
{
    double a=*(const double *)l,b=*(const double *)r;
    return (a>b)-(a<b);
}
/* 从给定变化前一拍开始检查采样间隔，不跨过长缺口确认调节时间。 */
static int continuous(const Row *a,size_t k,size_t n,double eps)
{
    const size_t count=n-k;
    double *gap=malloc(count*sizeof(*gap));
    if(!gap) return 0;
    for(size_t i=0;i<count;i++) gap[i]=a[k+i].t-a[k+i-1].t;
    qsort(gap,count,sizeof(*gap),ascending);
    const double median=0.5*gap[(count-1)/2]+0.5*gap[count/2];
    const int ok=gap[count-1]<=4.0*median+eps;
    free(gap);
    return ok;
}
static int measure(const Row *a,size_t n,double band_pct,double hold_ms,Metrics *m)
{
    size_t step=0,changes=0;
    if(n<4 || n>MAX_ROWS || !(band_pct>0 && band_pct<=25) ||
       !isfinite(hold_ms) || hold_ms<0) return 0;
    for(size_t i=0;i<n;i++) {
        if(!isfinite(a[i].t)||!isfinite(a[i].r)||!isfinite(a[i].y)) return 0;
        if(i && !(a[i].t>a[i-1].t)) return 0;
        if(i && fabs(a[i].r-a[i-1].r)>1e-9) { changes++; step=i; }
    }
    if(changes!=1 || n-step<3 || !isfinite(a[n-1].t-a[0].t)) return 0;
    const double t0=a[step].t,before=a[step-1].r,target=a[step].r;
    const double jump=target-before,amp=fabs(jump),sign=jump>0?1.0:-1.0;
    const double delta=target-a[step-1].y;
    const double tol=32*DBL_EPSILON*fmax(1e-100,fmax(fabs(target),fabs(before)));
    const double eps=32*DBL_EPSILON*fmax(1.0,fmax(fabs(t0),fabs(a[n-1].t)));
    const double flat=amp*1e-6+tol;
    if(!isfinite(amp)||!isfinite(delta)||sign*delta<=tol) return 0;
    if(step>1 && fabs(a[step-2].r-before)>flat) return 0;
    if(!continuous(a,step,n,eps)) return 0;

    /* 与网页相同，按阶跃前反馈到新给定的距离归一化。下降沿同样按 0 到 1 处理。 */
    *m=(Metrics){0};
    Tracking *x=&m->tracking;
    x->initial=a[step-1].y;
    x->peak=a[step].y;
    x->width=fabs(delta)*(band_pct/100.0);
    x->at[0]=x->at[1]=x->rise=x->entry=x->hold=x->settling=x->confirm=-1;
    size_t hit=step;
    double last=0.0,prev_error=0.0;
    int middle=0;
    const double frac[]={0.1,0.9};
    for(size_t i=step;i<n;i++) {
        const double p=(a[i].y-x->initial)/delta,e=fabs(target-a[i].y);
        if(fabs(a[i].r-target)>flat || !isfinite(p) || !isfinite(e) ||
           !isfinite((a[i].y-before)/jump)) return 0;
        if(sign*(a[i].y-x->peak)>0) { x->peak=a[i].y; x->peak_time=a[i].t-t0; }
        if(p>0.1 && p<0.9) middle=1;
        /* 阶跃后的第一点若已越过阈值，缺少左端点，不能把穿越时间写成 0。 */
        for(size_t j=0;j<2;j++) {
            if(i==step) {
                x->past[j]=p>frac[j]+1e-12;
                x->level[j]=x->initial+delta*frac[j];
            }
            if(!x->past[j] && x->at[j]<0 && p>=frac[j]) {
                if(i==step) x->at[j]=0.0;
                else {
                    const double w=(frac[j]-last)/(p-last);
                    x->at[j]=a[i-1].t-t0+w*(a[i].t-a[i-1].t);
                }
            }
        }
        if(e>x->width*(1.0+1e-12)) hit=i+1;
        if(i>step) m->iae+=(0.5*prev_error+0.5*e)*(a[i].t-a[i-1].t);
        prev_error=e;
        last=p;
    }
    if(x->at[0]>=0 && x->at[1]>=0) {
        x->rise=x->at[1]-x->at[0];
        x->no_middle=!middle;
    }
    /* 从最后一次越界后的第一点算起。至少观测两点才能给出保持时长。 */
    x->inside=n-hit;
    x->status="outside";
    if(x->inside) {
        x->entry=a[hit].t-t0;
        x->status="short";
        if(x->inside>=2) x->hold=a[n-1].t-a[hit].t;
        for(size_t i=hit+1;i<n;i++) {
            if(a[i].t-a[hit].t+eps>=hold_ms/1000.0) {
                x->confirm=a[i].t-t0;
                x->settling=x->entry;
                x->status="settled";
                break;
            }
        }
    }
    const double excess=fmax(0.0,sign*(x->peak-target));
    x->overshoot=excess*100.0/fabs(delta);
    m->count=n; m->step=step; m->target=target; m->amplitude=amp;
    m->overshoot=excess*100.0/amp; m->final_error=a[n-1].y-target;
    return isfinite(m->iae) && isfinite(m->overshoot) && isfinite(x->overshoot)
        && isfinite(x->level[0]) && isfinite(x->level[1]);
}
static int analyze(const Row *a,size_t n,Metrics *m)
{
    return measure(a,n,2.0,100.0,m);
}
/* 仅时间字段内部用 -1 表示缺测，输出 JSON null。 */
static void duration(const char *field,double seconds)
{
    printf(",\"%s\":",field);
    if(seconds<0) fputs("null",stdout);
    else printf("%.17g",seconds);
}
static void report(const Row *a,const Metrics *m,double band_pct,double hold_ms)
{
    const Tracking *x=&m->tracking;
    const size_t k=m->step;
    printf("{\"scope\":\"C strict CSV\",\"samples\":%zu,\"step_time_s\":%.17g,"
           "\"amplitude\":%.17g,\"overshoot_percent\":%.17g,\"iae\":%.17g,"
           "\"final_sample_error\":%.17g,\"tracking\":{",
           m->count,a[k].t,m->amplitude,m->overshoot,m->iae,m->final_error);
    printf("\"initial\":%.17g,\"target\":%.17g,\"peak\":%.17g,\"peak_time_s\":%.17g,"
           "\"start_s\":%.17g,\"end_s\":%.17g,\"command_before\":%.17g",
           x->initial,m->target,x->peak,x->peak_time,a[k].t,a[m->count-1].t,a[k-1].r);
    for(size_t j=0;j<2;j++) {
        const int level=j?90:10;
        printf(",\"crossing_%d_level\":%.17g,\"crossing_%d_already_past\":%d",
               level,x->level[j],level,x->past[j]);
        duration(j?"crossing_90_s":"crossing_10_s",x->at[j]);
    }
    duration("rise_time_s",x->rise);
    duration("last_entry_s",x->entry);
    duration("settling_time_s",x->settling);
    duration("hold_in_band_s",x->hold);
    duration("confirmed_at_s",x->confirm);
    printf(",\"no_sample_between_thresholds\":%d,\"band_pct\":%.17g,"
           "\"minimum_hold_ms\":%.17g,\"samples_in_final_band\":%zu,"
           "\"overshoot_pct\":%.17g,\"band_half_width\":%.17g,\"settling_status\":\"%s\","
           "\"final_error\":%.17g,\"iae\":%.17g}}\n",
           x->no_middle,band_pct,hold_ms,x->inside,x->overshoot,x->width,x->status,-m->final_error,m->iae);
}
static int number(const char *s,double *value)
{
    char *end;
    errno=0;
    *value=strtod(s,&end);
    return !errno && end!=s && !*end && isfinite(*value);
}
static int parse_text(const char *text,Row *rows,size_t *n)
{
    int ok; FILE *f=tmpfile(); assert(f); assert(fputs(text,f)>=0); rewind(f);
    ok=read_csv(f,rows,n); fclose(f); return ok;
}
static void selftest(void)
{
    Row a[8]; size_t n=0U; Metrics m;
    assert(parse_text("time_s,reference,measurement\n0,0,0\n1,1,0\n2,1,0.5\n3,1,1.1\n",a,&n));
    assert(analyze(a,n,&m)); assert(fabs(m.iae-1.05)<1e-12 && fabs(m.overshoot-10)<1e-12);
    for(size_t i=0U;i<n;i++) { a[i].r=-a[i].r; a[i].y=-a[i].y; }
    assert(analyze(a,n,&m)&&fabs(m.overshoot-10)<1e-12);
    assert(fabs(m.tracking.at[0]-0.2)<1e-12 && fabs(m.tracking.at[1]-5.0/3.0)<1e-12);
    a[1].y=-0.3; a[3].y=-1.0;
    assert(analyze(a,n,&m) && m.tracking.past[0] && m.tracking.rise<0);
    assert(strcmp(m.tracking.status,"short")==0 && m.tracking.inside==1);
    a[3].r=-2; assert(!analyze(a,n,&m));
    assert(!parse_text("time_s,reference,measurement\n0,0,0\n0,1,0\n2,1,1\n3,1,1\n",a,&n));
    assert(!parse_text("time_s,reference,measurement\n0,0,0\n1,1,nan\n2,1,1\n3,1,1\n",a,&n));
    assert(!parse_text("time_s,reference,measurement\n0,0,0\n1,1,0,extra\n2,1,1\n3,1,1\n",a,&n));
    assert(!parse_text("time_s,measurement,reference\n0,0,0\n1,0,1\n2,1,1\n3,1,1\n",a,&n));
    puts("PASS CSV C subset: strict parsing, positive/negative step, IAE, overshoot, rejection");
}
int main(int argc,char **argv)
{
    Row *rows; size_t n=0U; Metrics m; FILE *f; int ok;
    if((argc==2 || argc==3) && strcmp(argv[1],"--demo")==0) {
        unsigned i;
        FILE *dest=argc==3 ? fopen(argv[2],"w") : stdout;
        if(!dest) { perror("write demo CSV"); return 2; }
        fputs("time_s,reference,measurement\n",dest);
        for(i=0U;i<=500U;i++) {
            double t=(double)i*0.01, reference=t>=0.5 ? 1.0 : 0.0;
            double measurement=t>=0.5 ? 1.0-exp(-(t-0.5)/0.2) : 0.0;
            fprintf(dest,"%.17g,%.17g,%.17g\n",t,reference,measurement);
        }
        int failed=ferror(dest);
        if(dest!=stdout && fclose(dest)!=0) failed=1;
        return failed ? 2 : 0;
    }
    if(argc==2 && strcmp(argv[1],"--selftest")==0) { selftest(); return 0; }
    double band=2.0,hold=100.0;
    const char *name=NULL;
    for(int i=1;i<argc;i++) {
        if(strcmp(argv[i],"--band-pct")==0) {
            if(++i>=argc || !number(argv[i],&band) || !(band>0 && band<=25)) goto usage;
        } else if(strcmp(argv[i],"--hold-ms")==0) {
            if(++i>=argc || !number(argv[i],&hold) || hold<0) goto usage;
        } else if(argv[i][0]=='-' || name) goto usage;
        else name=argv[i];
    }
    if(!name) goto usage;
    f=fopen(name,"r"); if(!f) { perror("open CSV"); return 2; }
    rows=malloc(MAX_ROWS*sizeof(*rows)); if(!rows) { fclose(f); return 2; }
    ok=read_csv(f,rows,&n) && measure(rows,n,band,hold,&m); fclose(f);
    if(!ok) {
        free(rows);
        fputs("Rejected: check time_s,reference,measurement, a single command step, initial feedback and time gaps\n",stderr);
        return 2;
    }
    report(rows,&m,band,hold);
    free(rows); return 0;
usage:
    fprintf(stderr,"Usage: %s --selftest | --demo [output.csv] | strict.csv [--band-pct 2] [--hold-ms 100]\n",argv[0]);
    return 2;
}
