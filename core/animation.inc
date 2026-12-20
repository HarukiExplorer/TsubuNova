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
                if(a.Smooth==1) f=f*f*(3.0f-2.0f*f);
                else if(a.Smooth>1 && f>0.0f && f<1.0f) {
                    // A packed cubic segment uses four unsigned percentage
                    // controls in the existing integer easing slot.
                    int bits=a.Smooth-2;
                    float x1=(bits&127)*0.01f,y1=((bits>>7)&127)*0.01f;
                    float x2=((bits>>14)&127)*0.01f,y2=((bits>>21)&127)*0.01f;
                    float lo=0.0f,hi=1.0f,u=0.5f;
                    for(int j=0;j<22;j++) {
                        u=(lo+hi)*0.5f;
                        float x=3.0f*u*(1.0f-u)*((1.0f-u)*x1+u*x2)+u*u*u;
                        if(x==f) break;
                        if(x<f) lo=u;else hi=u;
                    }
                    f=3.0f*u*(1.0f-u)*((1.0f-u)*y1+u*y2)+u*u*u;
                }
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
        float d=1.0f-u;
        return p+Route.Outgoing*(3.0f*d*d*u)+Route.Incoming*(3.0f*d*u*u);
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
