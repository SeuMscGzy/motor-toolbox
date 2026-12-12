/* Offline strict CSV subset: exactly time_s,reference,measurement, no quoting.
 * No acquisition, no automatic repair. Python version supports more features. */
#include <assert.h>
#include <errno.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define MAX_ROWS 100000U
typedef struct { double t,r,y; } Row;
typedef struct { size_t count,step; double target,amplitude,overshoot,iae,final_error; } Metrics;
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
static int analyze(const Row *a,size_t n,Metrics *m)
{
    size_t i,step=0U,changes=0U; double direction,peak=0.0,area=0.0,amp,target;
    if(n<4U) return 0;
    for(i=0U;i<n;i++) {
        if(!isfinite(a[i].t)||!isfinite(a[i].r)||!isfinite(a[i].y)) return 0;
        if(i && !(a[i].t>a[i-1U].t)) return 0;
        if(i && fabs(a[i].r-a[i-1U].r)>1e-9) { changes++; step=i; }
    }
    if(changes!=1U || n-step<3U) return 0;
    amp=fabs(a[step].r-a[step-1U].r); target=a[step].r;
    if(!isfinite(amp) || amp<=0.0) return 0;
    direction=a[step].r>a[step-1U].r ? 1.0 : -1.0;
    for(i=step;i<n;i++) {
        double excess=direction*(a[i].y-target);
        if(excess>peak) peak=excess;
        if(i>step) area+=0.5*(fabs(a[i-1U].y-target)+fabs(a[i].y-target))*(a[i].t-a[i-1U].t);
    }
    if(!isfinite(area)||!isfinite(peak*100.0/amp)||!isfinite(a[n-1U].y-target)) return 0;
    m->count=n; m->step=step; m->target=target; m->amplitude=amp;
    m->overshoot=peak*100.0/amp; m->iae=area; m->final_error=a[n-1U].y-target;
    return 1;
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
    if(argc!=2) { fprintf(stderr,"Usage: %s --selftest | --demo [output.csv] | strict_three_column.csv\n",argv[0]); return 2; }
    f=fopen(argv[1],"r"); if(!f) { perror("open CSV"); return 2; }
    rows=malloc(MAX_ROWS*sizeof(*rows)); if(!rows) { fclose(f); return 2; }
    ok=read_csv(f,rows,&n) && analyze(rows,n,&m); fclose(f);
    if(!ok) { free(rows); fputs("Rejected: strict 3-column CSV / single-step contract violated\n",stderr); return 2; }
    printf("{\"scope\":\"C subset: no rise/settling metrics\",\"samples\":%zu,\"step_time_s\":%.17g,\"amplitude\":%.17g,\"overshoot_percent\":%.17g,\"iae\":%.17g,\"final_sample_error\":%.17g}\n",m.count,rows[m.step].t,m.amplitude,m.overshoot,m.iae,m.final_error);
    free(rows); return 0;
}
