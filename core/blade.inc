    // Base and tip at one instant of a preview swing, in local centimetres.
    // The surface spans both points at each sample, independent of the eye.
    static V BladePoint(BLADE_LAYER,float age,float radial) {
        float u=age/l.Life;
        float t=u*u*(3.0f-2.0f*u);
        float angle=Tau*l.Turns*(t-0.5f);
        float x=Sin(angle),y=Cos(angle);
        float arm=l.Radius*radial;
        float rise=l.Height*(t-0.5f);
        float arc=0.5f*l.Gravity*age*(age-l.Life);
        float z=l.Offset+rise+arc+arm*(0.31f*y+0.13f*Sin(angle*2.0f));
        return VECTOR(arm*x,arm*y*0.95f-l.Radius*0.31f,z);
    }

    // Bind the same 3D cross-section to a history of world-space sockets.
    // History is measured on the game clock, independently of time remapping.
    static V BladePosition(BLADE_LAYER,BladePath path,float age,float radial) {
        if(path.Count==0) return BladePoint(l,age,radial);
        float at=l.Delay+age;
        int lo=0,hi=path.Count-1;
        while(hi-lo>1) {
            int mid=(lo+hi)/2;
            if(path.Marks[mid].Time<at) lo=mid;
            else hi=mid;
        }
        BladeMark a=path.Marks[lo],b=path.Marks[hi];
        float dt=b.Time-a.Time;
        float blend=dt>0.000001f?(at-a.Time)/dt:0.0f;
        if(blend<0.0f) blend=0.0f;
        if(blend>1.0f) blend=1.0f;
        V root=a.Grip+(b.Grip-a.Grip)*blend;
        V tip=a.Tip+(b.Tip-a.Tip)*blend;
        return root+(tip-root)*radial;
    }

    // One continuous sheet and two soft edge strips. The latter remain
    // visible at grazing angles and use the same tangent as the moving edge.
    BLADE_SIGNATURE {
        float head=path.Count>0?time-l.Delay:clock*l.Life;
        float span=l.Trail>0.0f?l.Trail:0.25f*l.Life;
        float strength=l.Glow*Fade(clock*14.0f)*Fade(6.0f*(1.0f-clock));
        float inner=0.92f-l.Spread*0.84f;
        float phase=clock*0.875f;
        V oldRoot=BladePosition(l,path,head,inner);
        V oldTip=BladePosition(l,path,head,1.0f);
        V oldSide=right;
        for(int i=0;i<RuntimeLimits.BladeSteps;i++) {
            float v=(float)i/RuntimeLimits.BladeSteps;
            float w=(float)(i+1)/RuntimeLimits.BladeSteps;
            float age=head-span*w;
            V root=BladePosition(l,path,age>0.0f?age:0.0f,inner);
            V tip=BladePosition(l,path,age>0.0f?age:0.0f,1.0f);
            V motion=oldTip-tip;
            V handle=oldRoot-root;
            if(path.Count>0&&handle.Dot(handle)>motion.Dot(motion)) motion=handle;
            V side=BeamSide(motion,right,up);
            if(i==0) oldSide=side;
            if(side.Dot(oldSide)<0.0f) side=side*(-1.0f);
            float power=motion.Dot(motion)>0.0000001f?strength:0.0f;
            float fade=1.0f-Fade(v);
            V tint=l.Start*fade+l.End*(1.0f-fade);
            float style=59.0f+phase;
            float body=power*(mode==0?0.75f:mode==2?1.28f:1.0f);
            Vertex a=MAKE_VERTEX(oldRoot,0.0f,v,tint,body,style);
            Vertex b=MAKE_VERTEX(oldTip,1.0f,v,tint,body,style);
            Vertex c=MAKE_VERTEX(tip,1.0f,w,tint,body,style);
            Vertex d=MAKE_VERTEX(root,0.0f,w,tint,body,style);
            EMIT_SURFACE
            for(int j=0;j<2;j++) {
                float drift=mode==1?0.15f*Sin(Tau*(3.0f*v-clock)):0.0f;
                float driftNext=mode==1?0.15f*Sin(Tau*(3.0f*w-clock)):0.0f;
                float radius=l.Size*(j==0?3.6f:1.8f);
                V p=oldTip+(oldRoot-oldTip)*(j==0?0.0f:0.29f+drift);
                V q=tip+(root-tip)*(j==0?0.0f:0.29f+driftNext);
                V edge=oldSide*(radius*(1.0f-v));
                V next=side*(radius*(1.0f-w));
                float energy=power*fade*(j==0?1.16f:mode==0?0.16f:0.65f);
                style=48.0f+mode+phase;
                a=MAKE_VERTEX(p-edge,-1.0f,v,tint,energy,style);
                b=MAKE_VERTEX(p+edge,1.0f,v,tint,energy,style);
                c=MAKE_VERTEX(q+next,1.0f,w,tint,energy,style);
                d=MAKE_VERTEX(q-next,-1.0f,w,tint,energy,style);
                EMIT_SURFACE
            }
            oldSide=side;oldRoot=root;oldTip=tip;
        }
    }
