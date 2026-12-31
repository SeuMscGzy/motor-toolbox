#!/usr/bin/env python3
"""Offline CSV quality checks and single-step metrics; Python standard library."""
import argparse
import csv
import io
import json
import math
import sys
import statistics

COLUMNS = ("time_s", "reference", "measurement")


def load(stream):
    reader = csv.DictReader(stream)
    fields = reader.fieldnames or []
    if any(fields.count(name) != 1 for name in COLUMNS):
        raise ValueError("required columns exactly once: " + ", ".join(COLUMNS))
    rows = []
    for row in reader:
        line = reader.line_num
        try:
            values = tuple(float(row[name]) for name in COLUMNS)
        except (ValueError, TypeError, KeyError) as e:
            raise ValueError("missing/non-numeric value at line %d" % line) from e
        if not all(math.isfinite(v) for v in values):
            raise ValueError("non-finite value at line %d" % line)
        if rows and values[0] <= rows[-1][0]:
            raise ValueError("time must strictly increase, line %d" % line)
        rows.append(values)
    if len(rows) < 4:
        raise ValueError("at least four data rows required")
    return rows


def analyze(rows, band=.02, dwell=.1):
    """band 为阶跃幅度的比例，dwell 以秒计。"""
    if not 0 < band <= .25 or not math.isfinite(dwell) or dwell < 0:
        raise ValueError("0 < band <= .25 and dwell >= 0 required")
    if len(rows) < 4 or not all(math.isfinite(x) for row in rows for x in row):
        raise ValueError("need at least four finite samples")
    changes = [i for i in range(1, len(rows)) if abs(rows[i][1]-rows[i-1][1]) > 1e-9]
    if len(changes) != 1:
        raise ValueError("exactly one reference step required; split multi-step runs first")
    k = changes[0]
    if len(rows)-k < 3:
        raise ValueError("at least three samples after step required")
    t0, target, _ = rows[k]
    _, previous, initial = rows[k-1]
    delta = target-previous
    span = rows[-1][0]-rows[0][0]
    if not math.isfinite(delta) or not math.isfinite(span):
        raise ValueError("reference or time span exceeds numeric range")
    intervals = [b[0]-a[0] for a,b in zip(rows,rows[1:])]
    if min(intervals) <= 0:
        raise ValueError("timestamps must strictly increase")
    # 跳变前一拍到记录末点。长空隙内无法验证反馈是否一直在带内。
    gaps = intervals[k-1:]
    eps = 32*sys.float_info.epsilon*max(1., abs(t0), abs(rows[-1][0]))
    if max(gaps) > 4*statistics.median(gaps)+eps:
        raise ValueError("sample gap exceeds four median intervals")
    direction = 1 if delta > 0 else -1
    amplitude = abs(delta)
    post = rows[k:]
    errors = [abs(r[2]-target) for r in post]
    # 旧字段按给定幅值归一化，新字段 tracking 与网页一致，按前一拍反馈归一化。
    change = target-initial
    floor = 32*sys.float_info.epsilon*max(1e-100, abs(target), abs(previous))
    flat = 1e-6*amplitude + floor
    if (k > 1 and abs(rows[k-2][1]-previous) > flat) or any(abs(r[1]-target) > flat for r in post):
        raise ValueError("reference is not constant either side of step")
    if not math.isfinite(change) or direction*change <= floor:
        raise ValueError("initial feedback at or past new target")
    peak = max(post, key=lambda row: direction*row[2])
    excess = max(0.,direction*(peak[2]-target))
    overshoot = excess*100/amplitude
    iae = sum((.5*errors[i]+.5*errors[i+1])*(b[0]-a[0])
              for i,(a,b) in enumerate(zip(post,post[1:])))
    if not all(math.isfinite(x) for x in (iae, overshoot, excess*100/abs(change))):
        raise ValueError("computed IAE or overshoot exceeds numeric range")

    def crossing(origin, level, interpolate):
        progress = [(r[2]-origin)/(target-origin) for r in post]
        if not all(map(math.isfinite, progress)):
            raise ValueError("normalized current exceeds numeric range")
        if interpolate and progress[0] > level+1e-12:
            return None
        for i, value in enumerate(progress):
            if value >= level:
                if not interpolate or i == 0:
                    return post[i][0]-t0
                w = (level-progress[i-1])/(value-progress[i-1])
                return (post[i-1][0]-t0)+w*(post[i][0]-post[i-1][0])
        return None

    def settle(width):
        outside = [i for i, v in enumerate(errors) if v > width*(1+1e-12)]
        first = outside[-1]+1 if outside else 0
        if first == len(post):
            return "outside", None, None, None, 0
        start = post[first][0]
        hold = post[-1][0]-start if first+1 < len(post) else None
        confirm = next((r[0] for r in post[first+1:] if r[0]-start+eps >= dwell), None)
        if confirm is None:
            return "short", None, hold, None, len(post)-first
        return "settled", start-t0, hold, confirm-t0, len(post)-first

    raw = [crossing(previous,p,False) for p in (.1,.9)]
    sampled_rise = None if None in raw else raw[1]-raw[0]
    _, settling, _, _, _ = settle(amplitude*band)
    t10, t90 = (crossing(initial,p,True) for p in (.1,.9))
    status, ts, hold, confirmed, inside = settle(abs(change)*band)
    progress = [(r[2]-initial)/change for r in post]
    tracking = {
        "start_s":t0, "end_s":rows[-1][0], "command_before":previous,
        "crossing_10_level":initial+.1*change, "crossing_90_level":initial+.9*change,
        "crossing_10_already_past":int(progress[0] > .1+1e-12),
        "crossing_90_already_past":int(progress[0] > .9+1e-12),
        "no_sample_between_thresholds":int(None not in (t10,t90) and not any(.1 < v < .9 for v in progress)),
        "last_entry_s":post[-inside][0]-t0 if inside else None, "samples_in_final_band":inside,
        "band_pct":100*band, "minimum_hold_ms":1000*dwell,
        "initial":initial, "target":target, "peak":peak[2], "peak_time_s":peak[0]-t0,
        "crossing_10_s":t10, "crossing_90_s":t90,
        "rise_time_s":None if t10 is None or t90 is None else t90-t10,
        "overshoot_pct":excess*100/abs(change), "band_half_width":abs(change)*band,
        "settling_time_s":ts, "hold_in_band_s":hold, "confirmed_at_s":confirmed,
        "settling_status":status, "final_error":target-post[-1][2], "iae":iae,
    }
    if not all(math.isfinite(x) for x in tracking.values() if isinstance(x,(int,float))):
        raise ValueError("non-finite tracking metric")
    mean_dt = span/len(intervals)
    warnings = []
    if max(abs(d-mean_dt) for d in intervals) > .01*mean_dt:
        warnings.append("sampling interval varies by more than 1%; metrics use actual timestamps")
    if abs(initial-previous) > band*amplitude:
        warnings.append("pre-step measurement is not near previous reference; compare tracking")
    if settling is None:
        warnings.append("settling not demonstrated within recorded horizon and dwell requirement")
    if tracking["rise_time_s"] is None:
        warnings.append("at least one threshold crossing was not captured")
    return {"samples":len(rows),"step_time_s":t0,"reference_step":delta,"overshoot_percent":overshoot,
            "rise_10_90_s_sampled":sampled_rise,"settling_s_observed":settling,"band_fraction":band,
            "minimum_observed_dwell_s":dwell,"iae_signal_unit_s":iae,
            "last_sample_error":post[-1][2]-target,"tracking":tracking,"warnings":warnings}


def demo_text():
    s = io.StringIO()
    writer = csv.writer(s)
    writer.writerow(COLUMNS)
    for k in range(501):
        t = k*.01
        r = 0. if t < .5 else 1.
        y = 0. if t < .5 else 1-math.exp(-(t-.5)/.2)
        writer.writerow((t,r,y))
    return s.getvalue()


def selftest():
    rows = load(io.StringIO(demo_text()))
    result = analyze(rows)
    assert result["overshoot_percent"] == 0
    assert abs(result["rise_10_90_s_sampled"]-.2*math.log(9)) <= .02
    assert abs(result["settling_s_observed"]+.2*math.log(.02)) <= .011
    track = result["tracking"]
    assert abs(track["rise_time_s"]-.2*math.log(9)) < 1e-4
    assert abs(track["confirmed_at_s"]-.89) < 1e-12
    assert track["settling_status"] == "settled"
    clipped = analyze([(0,0,0),(1,1,.5),(2,1,.91),(3,1,1)])
    assert clipped["tracking"]["rise_time_s"] is None
    assert clipped["tracking"]["settling_status"] == "short"
    negative = [(t,-r,-y) for t,r,y in rows]
    assert abs(analyze(negative)["rise_10_90_s_sampled"]-result["rise_10_90_s_sampled"]) < 1e-12
    for text in ("time_s,reference,measurement\n0,0,0\n0,1,1\n1,1,1\n2,1,1\n",
                 "time_s,reference,measurement\n0,0,0\n1,1,nan\n2,1,1\n3,1,1\n"):
        try:
            load(io.StringIO(text))
            raise AssertionError("invalid CSV accepted")
        except ValueError:
            pass
    try:
        analyze([(0,0,0),(1,1,0),(2,0,0),(3,0,0)])
        raise AssertionError("multiple steps accepted")
    except ValueError:
        pass
    for extreme in ([(0.,-1e308,0.),(1.,1e308,0.),(2.,1e308,0.),(3.,1e308,0.)],
                    [(0.,0.,0.),(1.,1.,1e308),(2.,1.,0.),(3.,1.,0.)],
                    [(0.,0.,0.),(1.,1.,-1e307),(1e200,1.,-1e307),(2e200,1.,0.)]):
        try:
            analyze(extreme)
        except ValueError:
            continue
        raise AssertionError("non-finite derived metrics accepted")
    short = analyze(rows[:70])
    assert short["settling_s_observed"] is None
    print("selftest: PASS; positive/negative steps, malformed data and short horizon checked")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", nargs="?", help="CSV with time_s,reference,measurement")
    p.add_argument("--selftest", action="store_true")
    p.add_argument("--demo", metavar="CSV", help="write synthetic single-step data")
    p.add_argument("--band-pct",type=float,default=2.,help="half width in percent, (0, 25] (default 2)")
    p.add_argument("--hold-ms",type=float,default=100.,help="minimum in-band duration, ms (default 100)")
    args = p.parse_args()
    if args.selftest:
        selftest()
        return
    if args.demo:
        with open(args.demo,"w",newline="",encoding="utf-8") as f:
            f.write(demo_text())
        print("Synthetic single-step data written to",args.demo)
        return
    if not args.input:
        p.error("provide input CSV, --demo PATH, or --selftest")
    try:
        with open(args.input,encoding="utf-8-sig",newline="") as f:
            result = analyze(load(f),args.band_pct/100,args.hold_ms/1000)
    except (ValueError,OSError) as e:
        p.exit(2,"Input rejected: %s\n" % e)
    print(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False))


if __name__ == "__main__":
    main()
