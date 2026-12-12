/* Scalar horizon-1 MPC, identical ideal model to mpc_lab.py. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
typedef struct {double a,b,q,rho,lo,hi;} Model;
static int control(double x,double ref,Model m,double *u,double *prediction){
 if(!u||!prediction||!isfinite(x)||!isfinite(ref)||!isfinite(m.a)||!isfinite(m.b)||!isfinite(m.q)||!isfinite(m.rho)||!isfinite(m.lo)||!isfinite(m.hi)||m.q<=0||m.rho<=0||m.lo>m.hi||m.b==0)return 0;
 double free_u=m.q*m.b*(ref-m.a*x)/(m.q*m.b*m.b+m.rho);
 double out=fmax(m.lo,fmin(m.hi,free_u)),next=m.a*x+m.b*out;
 if(!isfinite(free_u)||!isfinite(next))return 0;
 *u=out;*prediction=next;return 1;
}
static double cost(double u,double x,double ref,Model m){double err=m.a*x+m.b*u-ref;return m.q*err*err+m.rho*u*u;}
int main(int argc,char **argv){
 Model m={.96,.04,10,.1,-1,1};double u=0,next=0,xs[]={-2,-.2,0,.4,2},rs[]={-1,0,1};
 for(int j=0;j<5;j++)for(int k=0;k<3;k++){
  assert(control(xs[j],rs[k],m,&u,&next));assert(u>=-1&&u<=1);
  for(int i=0;i<2001;i++)assert(cost(u,xs[j],rs[k],m)<=cost(-1+i*.001,xs[j],rs[k],m)+1e-12);
 }
 assert(control(0,10,m,&u,&next)&&u==1);assert(control(0,-10,m,&u,&next)&&u==-1);
 Model bad=m;bad.rho=0;assert(!control(0,0,bad,&u,&next));assert(!control(NAN,0,m,&u,&next));
 if(argc==3&&!strcmp(argv[1],"--output")){
  FILE *f=fopen(argv[2],"w");if(!f){perror(argv[2]);return 1;}
  fprintf(f,"time_s,reference,measurement,control,predicted_next\n");double x=0;
  for(int k=0;k<501;k++){double t=k*.01,r=t<2.5?.5:-.3;assert(control(x,r,m,&u,&next));fprintf(f,"%.17g,%.17g,%.17g,%.17g,%.17g\n",t,r,x,u,next);x=next;}
  if(fclose(f)){perror("close");return 1;}
 }else if(argc!=1&&!(argc==2&&!strcmp(argv[1],"--selftest"))){fprintf(stderr,"Usage: %s [--selftest | --output file.csv]\n",argv[0]);return 2;}
 puts("PASS MPC: optimum vs 2001-point grid at 15 pairs; boundaries and invalid inputs");return 0;
}
