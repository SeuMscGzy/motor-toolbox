/* 教学用自定义 CAN 载荷，不是任何实机协议。不访问总线或电机。
 * 控制帧保持心跳；参数帧暂存，只有显式 apply_pending 才成为活动参数。 */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct { uint32_t id; unsigned extended, remote, dlc; uint8_t data[8]; } Frame;
typedef struct {
    uint32_t last_control_ms;
    unsigned control_seen, enable, clear_request;
    uint16_t active_kp, active_ki, pending_kp, pending_ki;
    unsigned pending, applications;
} Receiver;
enum { BAD = -1, IGNORED = 0, CONTROL = 1, STAGED = 2, UNCHANGED = 3 };
static uint16_t be16(const uint8_t *p) { return (uint16_t)(((uint16_t)p[0] << 8) | p[1]); }
static int receive(Receiver *r, const Frame *f, uint32_t now_ms)
{
    uint16_t a, b;
    if (f->id != UINT32_C(0x101) && f->id != UINT32_C(0x102)) return IGNORED;
    if (f->extended != 1U || f->remote != 0U || f->dlc != 8U) return BAD;
    a = be16(f->data); b = be16(f->data + 2);
    if (f->id == UINT32_C(0x101)) {
        if ((a & UINT16_C(0xfffc)) != 0U || b != 0U || be16(f->data+4) != 0U || be16(f->data+6) != 0U) return BAD;
        /* 不对控制帧去重：相同数据仍刷新心跳并再次提出清故障请求。 */
        r->last_control_ms = now_ms; r->control_seen = 1U;
        r->clear_request = (a >> 1) & 1U;
        r->enable = (a & 1U) && !r->clear_request;
        return CONTROL;
    }
    /* 示例限定 kp/ki 为无符号毫单位，保留字必须为零。 */
    if (a > 10000U || b > 10000U || be16(f->data+4) != 0U || be16(f->data+6) != 0U) return BAD;
    if (r->pending && a == r->pending_kp && b == r->pending_ki) return UNCHANGED;
    /* A 活动、B 待用，再收到 A：显式取消 B，不能误称未改变而留下 B。 */
    if (a == r->active_kp && b == r->active_ki) { r->pending = 0U; return UNCHANGED; }
    r->pending_kp = a; r->pending_ki = b; r->pending = 1U;
    return STAGED;
}
static int apply_pending(Receiver *r, unsigned safe_boundary)
{
    if (!safe_boundary || !r->pending) return 0;
    r->active_kp = r->pending_kp; r->active_ki = r->pending_ki;
    r->pending = 0U; ++r->applications; return 1;
}
static unsigned timed_out(const Receiver *r, uint32_t now_ms)
{
    return !r->control_seen || (uint32_t)(now_ms-r->last_control_ms) >= UINT32_C(200);
}
int main(void)
{
    Receiver r = {0}; Frame f = {UINT32_C(0x102),1U,0U,8U,{0U,100U,0U,20U,0U,0U,0U,0U}};
    assert(receive(&r,&f,10U)==STAGED && r.active_kp==0U);
    assert(receive(&r,&f,11U)==UNCHANGED && r.pending);
    assert(!apply_pending(&r,0U)); assert(apply_pending(&r,1U));
    assert(r.active_kp==100U && r.applications==1U);
    assert(receive(&r,&f,12U)==UNCHANGED && !r.pending);
    f.data[1]=101U; assert(receive(&r,&f,13U)==STAGED);
    f.data[1]=100U; assert(receive(&r,&f,14U)==UNCHANGED && !r.pending);
    f.dlc=7U; assert(receive(&r,&f,15U)==BAD); f.dlc=8U;
    f.remote=1U; assert(receive(&r,&f,15U)==BAD); f.remote=0U;
    f.data[4]=1U; assert(receive(&r,&f,15U)==BAD); f.data[4]=0U;
    f.data[0]=255U; assert(receive(&r,&f,15U)==BAD);
    f.id=UINT32_C(0x101); memset(f.data,0,sizeof(f.data)); f.data[1]=1U;
    assert(receive(&r,&f,20U)==CONTROL && r.enable);
    assert(receive(&r,&f,100U)==CONTROL && !timed_out(&r,299U));
    assert(timed_out(&r,300U)); f.data[1]=2U;
    assert(receive(&r,&f,301U)==CONTROL && r.clear_request && !r.enable);
    assert(receive(&r,&f,302U)==CONTROL && r.clear_request);
    r.last_control_ms=UINT32_MAX-49U;
    assert(!timed_out(&r,100U)); assert(timed_out(&r,150U));
    puts("CAN selftest PASS: validate -> stage -> explicit apply; heartbeat retained");
    return 0;
}
