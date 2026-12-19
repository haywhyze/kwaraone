"""Check a local KwaraOne judges' export. Requires FFmpeg and OpenCV."""
import json
from pathlib import Path
import re
import subprocess as sp
import sys
import cv2

def timestamp(value):
    h,m,s,ms=map(int,re.split('[:,]',value))
    return ((h*60+m)*60+s)+ms/1000

def verify(path,subtitles):
    info=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',path]))
    streams={s['codec_type']:s for s in info['streams']}
    duration=float(info['format']['duration'])
    assert 118 <= duration <= 120
    v,a=streams['video'],streams['audio']
    assert (v['codec_name'],v['pix_fmt'],v['r_frame_rate'])==('h264','yuv420p','24/1')
    assert v['width']>=1280 and v['width']*9==v['height']*16
    assert a['codec_name']=='aac' and abs(float(a['duration'])-duration)<.09
    last=0
    cues=Path(subtitles).read_text().strip().split('\n\n')
    for i,cue in enumerate(cues,1):
        num,times,*words=cue.splitlines()
        start,end=map(timestamp,times.split(' --> '))
        assert int(num)==i and last<=start<end<=duration and words, i
        last=end
    assert len(cues)==28 and 'Yorùbá' in cues[18]
    cap=cv2.VideoCapture(str(path))
    for t,suffix in [(43,''),(113,'/present')]:
        cap.set(cv2.CAP_PROP_POS_MSEC,t*1000)
        ok,frame=cap.read()
        assert ok
        decoded=cv2.QRCodeDetector().detectAndDecode(frame)[0]
        assert decoded=='https://app.kwaraone.workers.dev/r/KW-8913'+suffix,(t,decoded)
    cap.release()
    sp.run(['ffmpeg','-v','error','-xerror','-i',path,'-f','null','-'],check=True)
    print(Path(path).name, duration, v['width'], v['height'], v['nb_frames'], 'frames, stereo channels',a['channels'],len(cues),'captions, both QR destinations verified')

if __name__=='__main__':
    verify(sys.argv[1],sys.argv[2])
