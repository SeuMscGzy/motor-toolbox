/* 离线事件分析。软件影子寄存器写完不等于活动寄存器装载，更不等于门极动作。 */
#include <assert.h>
#include <math.h>
#include <stdio.h>
typedef struct {
    double sample_us, eoc_us, write_done_us, target_load_us;
    double observed_load_us; unsigned load_observed;
} Trace;
typedef struct { double compute_us, margin_us, sample_to_target_us; unsigned timely, load_confirmed; } Result;
static int analyze(Trace t, double guard_us, Result *r)
{
    if (!isfinite(t.sample_us)||!isfinite(t.eoc_us)||!isfinite(t.write_done_us)||
        !isfinite(t.target_load_us)||!isfinite(guard_us)||guard_us<0.0||t.load_observed>1U ||
        t.sample_us>t.eoc_us||t.eoc_us>t.write_done_us||t.eoc_us>t.target_load_us) return 0;
    if (t.load_observed && (!isfinite(t.observed_load_us)||t.observed_load_us<t.write_done_us)) return 0;
    r->compute_us=t.write_done_us-t.eoc_us;
    r->margin_us=t.target_load_us-t.write_done_us;
    r->sample_to_target_us=t.target_load_us-t.sample_us;
    /* 示例合同：余量必须严格大于 guard，恰好相等判不合格。 */
    r->timely=r->margin_us>guard_us;
    r->load_confirmed=t.load_observed;
    return 1;
}
int main(void)
{
    Trace a={25.0,27.0,45.0,50.0,0.0,0U}; Result r;
    assert(analyze(a,2.0,&r)); assert(r.timely && !r.load_confirmed && r.margin_us==5.0);
    printf("write margin %.1f us; target delay %.1f us; actual load UNKNOWN\n",r.margin_us,r.sample_to_target_us);
    a.write_done_us=48.0; assert(analyze(a,2.0,&r)&&!r.timely);
    a.write_done_us=51.0; assert(analyze(a,2.0,&r)&&!r.timely&&r.margin_us<0.0);
    /* 错过目标可能下周期生效，但只能依据观测，不能自动断言。 */
    a.observed_load_us=100.0; a.load_observed=1U;
    assert(analyze(a,2.0,&r)&&r.load_confirmed);
    printf("late write; observed load delay %.1f us (not inferred)\n",a.observed_load_us-a.sample_us);
    a.observed_load_us=49.0; assert(!analyze(a,2.0,&r));
    a.load_observed=0U; a.sample_us=NAN; assert(!analyze(a,2.0,&r));
    a.sample_us=25.0; a.eoc_us=24.0; assert(!analyze(a,2.0,&r));
    puts("TIMING selftest PASS: deadline, equality, late write, invalid trace");
    return 0;
}
