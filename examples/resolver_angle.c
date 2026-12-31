/* 离线范例 · 旋变正余弦校正与角度解算
 * 输入为同步解调后的两路电压，单位 V。四组已知电角按 0°、90°、180°、270° 的顺序给出。
 * 用相反方向的均值估计中心，半差组成二维基底。示例按本组合成电压限定几何条件与归一化幅值。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { double x, y; } XY;
typedef struct { XY origin, u, v; } Map;
typedef struct { double angle, norm; } Result;

static bool valid(XY a) {
    return isfinite(a.x) && isfinite(a.y) && fabs(a.x) <= 10 && fabs(a.y) <= 10;
}

static XY half(XY a, XY b, int sign) {
    return (XY){(a.x + sign*b.x)/2, (a.y + sign*b.y)/2};
}

static bool calibrate(const XY ref[4], Map *map) {
    if (!ref || !map) return false;
    for (int i = 0; i < 4; ++i) if (!valid(ref[i])) return false;
    XY a = half(ref[0], ref[2], 1), b = half(ref[1], ref[3], 1);
    if (hypot(a.x - b.x, a.y - b.y) > 0.02) return false;
    XY u = half(ref[0], ref[2], -1), v = half(ref[1], ref[3], -1);
    double det = u.x*v.y - u.y*v.x;
    double nu = hypot(u.x, u.y), nv = hypot(v.x, v.y);
    if (nu < .1 || nv < .1 || fabs(det) < .5*nu*nv) return false;
    *map = (Map){half(a, b, 1), u, v};
    return true;
}

static bool decode(Map m, XY z, Result *out) {
    if (!out || !valid(z)) return false;
    double x = z.x - m.origin.x, y = z.y - m.origin.y;
    double det = m.u.x*m.v.y - m.u.y*m.v.x;
    if (!isfinite(det) || fabs(det) < 1e-6) return false;
    double c = (x*m.v.y - y*m.v.x) / det;
    double s = (m.u.x*y - m.u.y*x) / det;
    double norm = hypot(c, s);
    if (!(norm >= .8 && norm <= 1.2)) return false;
    *out = (Result){atan2(s, c), norm};
    return true;
}

static double wrapped(double a) { return atan2(sin(a), cos(a)); }

static XY sensor(double a) {
    return (XY){.12 + 1.1*cos(a) - .03*sin(a), -.07 + .10*cos(a) + .92*sin(a)};
}

static void selftest(void) {
    double pi = acos(-1.0);
    XY ref[4];
    for (int j = 0; j < 4; ++j) ref[j] = sensor(j*pi/2);
    Map m = {0};
    Result r = {0};
    assert(calibrate(ref, &m));
    for (int j = -8; j <= 8; ++j) {
        double a = j*pi/4;
        assert(decode(m, sensor(a), &r) && fabs(wrapped(r.angle-a)) < 1e-10);
    }
    assert(!decode(m, m.origin, &r));
    assert(!decode(m, (XY){NAN, 0}, &r));
    ref[1] = ref[0]; ref[3] = ref[2];
    assert(!calibrate(ref, &m));
}

static int trace(void) {
    double pi = acos(-1.0);
    XY ref[4];
    for (int j = 0; j < 4; ++j) ref[j] = sensor(j*pi/2);
    Map m;
    if (!calibrate(ref, &m)) return 1;
    puts("time_s,cos_V,sin_V,angle_raw_rad,angle_rad,true_rad,raw_error_deg,error_deg,norm");
    for (int k = 0; k < 1000; ++k) {
        double a = 2*pi*((k % 200) + .5)/200;
        XY z = sensor(a);
        z.x += .004*sin(11*a); z.y -= .003*cos(13*a);
        double raw = atan2(z.y, z.x);
        Result r;
        if (!decode(m, z, &r)) return 1;
        printf("%.8f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f,%.9f\n", k/10000.0,
               z.x, z.y, raw, r.angle, wrapped(a), wrapped(raw-a)*180/pi,
               wrapped(r.angle-a)*180/pi, r.norm);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS resolver_angle C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace();
    fprintf(stderr, "Usage: %s [--selftest|--csv]\n", argv[0]);
    return 2;
}
