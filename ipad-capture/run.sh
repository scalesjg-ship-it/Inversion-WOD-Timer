#!/usr/bin/env bash
# Boots a 13-inch iPad simulator, seeds the gym name "Your Gym", runs each flow and
# saves a native simctl screenshot after it. Capture only; nothing is uploaded.
# Usage: run.sh <out dir>   (APP must point at the simulator .app)
set -uo pipefail
out=$1
here=$(cd "$(dirname "$0")" && pwd)
bundle=com.garrettscales.americana
mkdir -p "$out/logs"
xcrun simctl list devicetypes | grep -i ipad > "$out/logs/ipad-devicetypes.txt" || true
read -r runtime type name < <(xcrun simctl list -j | python3 -c '
import json,sys,re
d=json.load(sys.stdin)
rts=[r for r in d["runtimes"] if r["platform"]=="iOS" and r["isAvailable"]]
rts.sort(key=lambda r:[int(p) for p in r["version"].split(".")])
rt=rts[-1]
types=[t for t in d["devicetypes"] if "iPad" in t["name"]]
supported={t["identifier"] for t in rt.get("supportedDeviceTypes",[])} or {t["identifier"] for t in types}
def score(t):
    n=t["name"]
    if t["identifier"] not in supported: return -1
    if re.search(r"iPad Pro 13-inch \(M5", n): return 5
    if re.search(r"iPad Pro 13-inch \(M4", n): return 4
    if re.search(r"iPad Pro 13-inch", n): return 3
    if re.search(r"iPad Pro \(12\.9-inch\)", n): return 2
    if re.search(r"iPad Air 13-inch", n): return 1
    return -1
best=max(types,key=score)
assert score(best)>=0, "no 13-inch iPad"
print(rt["identifier"], best["identifier"], best["name"].replace(" ","_"))
')
echo "runtime $runtime type $type ($name)" | tee "$out/logs/device.txt"
udid=$(xcrun simctl create "Store-iPad13" "$type" "$runtime") || { echo "::error::create failed"; exit 1; }
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl ui "$udid" appearance dark || true
xcrun simctl status_bar "$udid" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 \
  --batteryState charged --batteryLevel 100 || true
xcrun simctl install "$udid" "$APP"
data=$(xcrun simctl get_app_container "$udid" $bundle data)
store="$data/Library/Application Support/$bundle/RCTAsyncLocalStorage_V1"
mkdir -p "$store"
python3 - "$store/manifest.json" <<'PY'
import json, sys
json.dump({"americana.branding.v1": json.dumps({"gymName": "Your Gym"})}, open(sys.argv[1], "w"))
PY
status=0
for screen in home countdown rounds amrap brand; do
  for attempt in 1 2; do
    if maestro --device "$udid" test --format junit --output "$out/logs/$screen-$attempt.xml" \
        --debug-output "$out/logs/$screen-$attempt" "$here/flows/$screen.yaml" > "$out/logs/$screen-$attempt.log" 2>&1; then
      sleep 1
      xcrun simctl io "$udid" screenshot --type=png "$out/ipad13-$screen.png"
      # a second frame a few seconds later, in case the first catches a transition
      sleep 3
      xcrun simctl io "$udid" screenshot --type=png "$out/ipad13-$screen-b.png"
      break
    fi
    echo "::warning::$screen attempt $attempt failed"
    tail -n 40 "$out/logs/$screen-$attempt.log"
    xcrun simctl io "$udid" screenshot --type=png "$out/ipad13-$screen-FAILED-$attempt.png"
    [ "$attempt" = 2 ] && status=1
  done
done
xcrun simctl shutdown "$udid" || true
exit $status
