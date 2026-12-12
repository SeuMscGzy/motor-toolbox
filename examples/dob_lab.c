/* Offline matched-disturbance demonstration. Same Euler plant as dob_lab.py. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
typedef struct {double score,estimate;} Result;
static Result simulate(int compensate,double dt){
 const double a=1.5,b=3,tau=.25,gain=.9;double y=0,previous=0,last_u=0,hat=0,score=0;
 for(int k=0;k<900;k++){
  double t=k*dt;
  if(k){double residual=(y-previous)/dt+a*previous-b*last_u;hat+=dt/(tau+dt)*(residual-hat);}
  double base=a/b+gain*(1-y),u=compensate?base-hat/b:base;u=fmax(-1,fmin(1,u));
  if(t>=4)score+=fabs(1-y)*dt;
  previous=y;last_u=u;double disturbance=t>=3?-.8:0;y+=dt*(-a*y+b*u+disturbance);
 }
 Result r={score,hat};return r;
}
int main(int argc,char **argv){
 if(argc>2||(argc==2&&strcmp(argv[1],"--selftest")&&strcmp(argv[1],"--parity"))){fprintf(stderr,"Usage: %s [--selftest | --parity]\n",argv[0]);return 2;}
 Result base=simulate(0,.01),dob=simulate(1,.01);assert(isfinite(base.score)&&isfinite(base.estimate)&&isfinite(dob.score)&&isfinite(dob.estimate));assert(dob.score<base.score&&fabs(dob.estimate+.8)<.01);
 if(argc==2&&!strcmp(argv[1],"--parity"))printf("baseline_iae,baseline_estimate,dob_iae,dob_estimate\n%.17g,%.17g,%.17g,%.17g\n",base.score,base.estimate,dob.score,dob.estimate);
 else printf("PASS synthetic matched load: IAE baseline=%.4f with DOB=%.4f estimate=%.4f\n",base.score,dob.score,dob.estimate);
 return 0;
}
