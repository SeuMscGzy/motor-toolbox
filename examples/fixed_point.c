/* C99 / offline Q15. No out-of-range signed casts or signed shifts. */
#include <assert.h>
#include <inttypes.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define Q_SCALE 32768
#define BASE_A 20.0
typedef struct {
    int64_t wide;
    int16_t code;
    bool outside_physical, clipped;
} Q15;

static Q15 clamp_code(int64_t wide, bool outside_physical) {
    int64_t limited = wide < INT16_MIN ? INT16_MIN : wide > INT16_MAX ? INT16_MAX : wide;
    return (Q15){wide, (int16_t)limited, outside_physical, wide != limited};
}

static bool encode(double current_a, Q15 *out) {
    /* Bound the teaching range before conversion to integer. */
    if (!out || !isfinite(current_a) || fabs(current_a) > 1000000.0) return false;
    const double x = current_a * Q_SCALE / BASE_A;
    *out = clamp_code((int64_t)round(x), current_a < -BASE_A || current_a > BASE_A*INT16_MAX/Q_SCALE);
    return true;
}

static Q15 multiply(int16_t a, int16_t b) {
    const int64_t prod = (int64_t)a*b;
    const int64_t absprod = prod < 0 ? -prod : prod;
    const int64_t q = (absprod + Q_SCALE/2)/Q_SCALE;
    return clamp_code(prod < 0 ? -q : q, prod < (int64_t)INT16_MIN*Q_SCALE || prod > (int64_t)INT16_MAX*Q_SCALE);
}

/* Wrong-path demonstration only: modular truncation expressed without UB. */
static int32_t wrap16(int64_t code) {
    const uint16_t bits = (uint16_t)code;
    return bits < Q_SCALE ? (int32_t)bits : (int32_t)bits - 65536;
}
static double decode(int32_t q) { return q*BASE_A/Q_SCALE; }

static void selftest(void) {
    Q15 r;
    assert(encode(-20,&r) && r.code == -32768 && !r.clipped && !r.outside_physical);
    assert(encode(20,&r) && r.wide == 32768 && r.code == 32767 && r.clipped && r.outside_physical);
    assert(encode(22,&r) && r.wide == 36045 && wrap16(r.wide)==-29491);
    assert(encode(-22,&r) && r.wide == -36045 && wrap16(r.wide)==29491);
    assert(encode(decode(32767),&r) && r.code==32767 && !r.clipped && !r.outside_physical);
    assert(encode(decode(32767)+decode(1)/4,&r) && r.code==32767 && !r.clipped && r.outside_physical);
    assert(encode(-decode(1)/2,&r) && r.code==-1);
    assert(encode(decode(1)/2,&r) && r.code==1);
    assert(!encode(NAN,&r) && !encode(INFINITY,&r) && !encode(1000001,&r));
    assert(multiply(24576,-16384).code==-12288);
    assert(multiply(-32768,-32768).code==32767 && multiply(-32768,-32768).clipped);
    assert(multiply(-32768,0).code==0 && multiply(1,-16384).code==-1 && multiply(1,16384).code==1);
    for(int32_t q=INT16_MIN;q<=INT16_MAX;q++){
        assert(encode(decode(q),&r) && r.code==q && !r.clipped && !r.outside_physical);
    }
    puts("PASS Q15 C: 65536 exact codes, signed half ties, endpoints, range flags and product.");
}

int main(int argc,char **argv) {
    if(argc==2 && strcmp(argv[1],"--selftest")==0){selftest();return 0;}
    if(argc!=1){fprintf(stderr,"Usage: %s [--selftest]\n",argv[0]);return 2;}
    const double cases[]={-22,-20,15,20,22,decode(32767),decode(32767)+decode(1)/4,-decode(1)/2,decode(1)/2};
    puts("input_a,wide_code,sat_code,wrap_code,outside_physical,clipped,sat_a,wrap_a");
    for(size_t i=0;i<sizeof(cases)/sizeof(*cases);i++){
        Q15 r;
        if(!encode(cases[i],&r))return 1;
        const int32_t wrapped=wrap16(r.wide);
        printf("%.12f,%" PRId64 ",%d,%" PRId32 ",%d,%d,%.12f,%.12f\n",cases[i],r.wide,(int)r.code,wrapped,r.outside_physical,r.clipped,decode(r.code),decode(wrapped));
    }
    return 0;
}
