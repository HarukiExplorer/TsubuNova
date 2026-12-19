    // Normalized layer clock. End keys hold; a key's easing controls its
    // outgoing segment. Playback time is warped without changing the seed.
    CURVE_SIGNATURE {
        int previous=-1;
        for(int i=0;i<KeyCount;i++) {
            Key point=Keys[i];
            if(point.Channel!=channel) continue;
            if(point.At>t) {
                if(previous<0) return point.Value;
                Key a=Keys[previous];
                float f=(t-a.At)/(point.At-a.At);
                if(a.Smooth!=0) f=f*f*(3.0f-2.0f*f);
                return a.Value+(point.Value-a.Value)*f;
            }
            previous=i;
        }
        return previous<0?fallback:Keys[previous].Value;
    }
    // Travel moves the whole emitter. Keep it on the unwarped event clock
    // so a progress curve on a spark cannot move the point of contact.
    TRAVEL_SIGNATURE {
        float u=(time-Delay)/Life;
        u=u<0.0f?0.0f:u>1.0f?1.0f:u;
        TRAVEL_VECTOR p=Route.From*(1.0f-u)+Route.To*u;
        p.Z+=4.0f*Route.Lift*u*(1.0f-u);
        return p;
    }
    ANIMATE_SIGNATURE {
        Layer l=SELF;
        if(KeyCount==0||time<Delay) return l;
        float t=(time-Delay)/Life;
        int path=PATH_VALUE;
        int cycle=(path<=MotionId.Drift&&path!=MotionId.Burst)?(int)t:0;
        t=t-cycle;
        if(t>1.0f) t=1.0f;
        float progress=Curve(ChannelId.Progress,t,-1.0f);
        if(progress>=0.0f&&time<Delay+(cycle+1)*Life) time=Delay+(cycle+progress)*Life;
        l.Glow*=Curve(ChannelId.Glow,t,1.0f);
        if(path==MotionId.Rock && l.Glow==0.0f) l.Glow=0.000001f;
        l.Scale=Curve(ChannelId.Scale,t,1.0f);
        if(path==MotionId.Horizon||path==MotionId.Wave||path==MotionId.Ground||path==MotionId.Shader) l.Radius*=l.Scale;
        else if(path!=MotionId.Volume) l.Size*=l.Scale;
        float mix=Curve(ChannelId.Color,t,-1.0f);
        if(mix>=0.0f) l.Start=l.End=Start*(1.0f-mix)+End*mix;
        l.Thermal=Curve(ChannelId.Heat,t,1.0f);
        return l;
    }
