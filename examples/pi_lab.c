/* C99 offline counterpart of pi_lab.py. Same update order and scenario. */
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
typedef struct {double kp,ki,kaw,lo,hi,integral;} PI;
static int step(PI *p,double error,double dt,double *output,double *raw){
 if(!p||!output||!raw||!isfinite(error)||!isfinite(dt)||dt<=0||
 !isfinite(p->kp)||!isfinite(p->ki)||!isfinite(p->kaw)||!isfinite(p->lo)||!isfinite(p->hi)||!isfinite(p->integral)||
 p->kp<0||p->ki<0||p->kaw<0||p->lo>=p->hi)return 0;
 double r=p->kp*error+p->integral,u=fmin(p->hi,fmax(p->lo,r));
 double next=p->integral+dt*(p->ki*error+p->kaw*(u-r));
 if(!isfinite(r)||!isfinite(next))return 0;
 *raw=r;*output=u;p->integral=next;return 1;
}
static void simulate(FILE *f,double *plain_score,double *anti_score){
 const double dt=.001,tau=.12,decay=exp(-dt/tau);double yp=0,ya=0;
 PI plain={2,4,0,-.6,.6,0},anti={2,4,8,-.6,.6,0};*plain_score=*anti_score=0;
 if(f)fprintf(f,"time_s,reference,plain_y,anti_y,plain_u,anti_u,plain_integral,anti_integral\n");
 for(int k=0;k<3001;k++){
  double t=k*dt,r=t<1.5?1:0,up,ua,raw;
  int ok1=step(&plain,r-yp,dt,&up,&raw),ok2=step(&anti,r-ya,dt,&ua,&raw);assert(ok1&&ok2);
  assert(up>=-.6&&up<=.6&&ua>=-.6&&ua<=.6);
  if(f)fprintf(f,"%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g,%.17g\n",t,r,yp,ya,up,ua,plain.integral,anti.integral);
  if(t>=1.5){*plain_score+=fabs(yp)*dt;*anti_score+=fabs(ya)*dt;}
  yp=decay*yp+(1-decay)*up;ya=decay*ya+(1-decay)*ua;
 }
}
int main(int argc,char **argv){
 FILE *f=NULL;if(argc==3&&!strcmp(argv[1],"--output")){f=fopen(argv[2],"w");if(!f){perror(argv[2]);return 1;}}
 else if(argc!=1&&!(argc==2&&!strcmp(argv[1],"--selftest"))){fprintf(stderr,"Usage: %s [--selftest | --output file.csv]\n",argv[0]);return 2;}
 PI p={2,4,8,-.6,.6,0};double u=0,raw=0;assert(step(&p,100,.001,&u,&raw)&&u==.6);p.integral=0;
 assert(!step(&p,1,0,&u,&raw)&&p.integral==0);assert(!step(&p,NAN,.001,&u,&raw));
 double plain,anti;simulate(f,&plain,&anti);assert(anti<plain);
 if(f&&fclose(f)){perror("close");return 1;}
 printf("PASS PI synthetic post-release IAE plain=%.12g anti=%.12g\n",plain,anti);return 0;
}
