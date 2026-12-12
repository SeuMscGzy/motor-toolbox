#!/usr/bin/env python3
"""Offline CSV quality checks and single-step metrics; Python standard library."""
import argparse
import csv
import io
import json
import math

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
    if not 0 < band < 1 or not math.isfinite(dwell) or dwell < 0:
        raise ValueError("0 < band < 1; dwell >= 0 required")
    changes = [i for i in range(1, len(rows)) if abs(rows[i][1]-rows[i-1][1]) > 1e-9]
    if len(changes) != 1:
        raise ValueError("exactly one reference step required; split multi-step runs first")
    k = changes[0]
    if len(rows)-k < 3:
        raise ValueError("at least three samples after step required")
    t0, target, _ = rows[k]
    previous = rows[k-1][1]
    delta = target - previous
    if not math.isfinite(delta) or not math.isfinite(rows[-1][0]-rows[0][0]):
        raise ValueError("reference step or time span exceeds numeric range")
    direction = 1 if delta > 0 else -1
    amplitude = abs(delta)
    # Normalization uses the commanded reference step, not measured initial state.
    post = rows[k:]
    progress = [direction*(r[2]-previous)/amplitude for r in post]
    errors = [abs(r[2]-target) for r in post]
    if not all(map(math.isfinite, progress + errors)):
        raise ValueError("tracking or normalized error exceeds numeric range")
    peak = max(direction*(r[2]-target) for r in post)
    overshoot = max(0., peak)/amplitude * 100
    crossings = []
    for level in (.1, .9):
        crossings.append(next((r[0]-t0 for r, p in zip(post, progress) if p >= level), None))
    rise = None if None in crossings else crossings[1]-crossings[0]
    bad = [i for i, r in enumerate(post) if abs(r[2]-target) > band*amplitude]
    candidate = bad[-1]+1 if bad else 0
    settling = None
    if candidate < len(post) and post[-1][0]-post[candidate][0] >= dwell:
        settling = post[candidate][0]-t0
    # Trapezoidal integration explicitly uses actual timestamps.
    iae = sum((.5*errors[i]+.5*errors[i+1])*(b[0]-a[0])
              for i,(a,b) in enumerate(zip(post,post[1:])))
    if not math.isfinite(iae) or not math.isfinite(overshoot):
        raise ValueError("computed IAE or overshoot exceeds numeric range")
    intervals = [b[0]-a[0] for a,b in zip(rows,rows[1:])]
    mean_dt = (rows[-1][0]-rows[0][0])/len(intervals)
    warnings = []
    if max(abs(d-mean_dt) for d in intervals) > .01*mean_dt:
        warnings.append("sampling interval varies by more than 1%; metrics use actual timestamps")
    if abs(rows[k-1][2]-previous) > band*amplitude:
        warnings.append("pre-step measurement is not near previous reference; rise metric interpretation limited")
    if settling is None:
        warnings.append("settling not demonstrated within recorded horizon and dwell requirement")
    return {"samples":len(rows),"step_time_s":t0,"reference_step":delta,"overshoot_percent":overshoot,
            "rise_10_90_s_sampled":rise,"settling_s_observed":settling,"band_fraction":band,
            "minimum_observed_dwell_s":dwell,"iae_signal_unit_s":iae,
            "last_sample_error":post[-1][2]-target,"warnings":warnings}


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
            result = analyze(load(f))
    except (ValueError,OSError) as e:
        p.exit(2,"Input rejected: %s\n" % e)
    print(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False))


if __name__ == "__main__":
    main()
