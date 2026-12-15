Shader "TsubuNova/Particle"
{
    Properties { [NoScaleOffset] _TsubuNovaVolume ("Volume atlas", 2D) = "white" {} }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" }
        GrabPass { "_TsubuNovaScene" }
        Pass
        {
            Blend One OneMinusSrcAlpha
            Cull Off
            ZWrite Off
            ColorMask RGB
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            #include "TsubuNovaOptics.cginc"
            #include "TsubuNovaSlice.cginc"
            sampler2D _TsubuNovaVolume;

            sampler2D _TsubuNovaScene;
            float _TsubuNovaSlope;
            struct Input {
                float4 pos : POSITION;
                float2 uv : TEXCOORD0;
                float2 info : TEXCOORD1;
                float4 tint : COLOR;
            };
            struct Output {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                float2 info : TEXCOORD1;
                float4 tint : COLOR;
                float4 screenPos : TEXCOORD2;
            };
            Output vert(Input v) {
                Output o;
                o.pos=UnityObjectToClipPos(v.pos);
                o.screenPos=ComputeGrabScreenPos(o.pos);
                o.uv=v.uv; o.info=v.info; o.tint=v.tint;
                return o;
            }
            float4 frag(Output i) : SV_Target {
                if(i.info.y>=62.) return fxSlice(float3(i.uv,i.info.x),i.tint.rgb,(i.info.y-62.)*(30./.875),_TsubuNovaVolume);
                if(i.info.y>=8.) {
                    float4 f=fxSurface(i.uv.x,i.uv.y,i.info.y,i.info.x,i.tint.r,i.tint.g,i.tint.b,_TsubuNovaSlope);
                    if(i.info.y<9.) {
                        float d=length(i.uv);
                        float k=(1.-smoothstep(.33,1.,d))*smoothstep(.20,.26,d);
                        if(k>0.) {
                            float2 offset=-i.uv*.056*k/max(.25,d);
                            #if UNITY_UV_STARTS_AT_TOP
                            offset.y=-offset.y;
                            #endif
                            float3 scene=tex2D(_TsubuNovaScene,i.screenPos.xy/i.screenPos.w+offset).rgb;
                            f.rgb+=scene*k*(1.-f.a);
                            f.a+=k*(1.-f.a);
                        }
                    }
                    return f;
                }
                float2 q=abs(i.uv);
                float style=fmod(i.info.y,4.0);
                bool streak=i.info.y>3.5;
                float r=streak?q.x:length(q);
                float e=exp2(-9.*r*r);
                if(style>2.5) e=1.-smoothstep(.55,.95,1.6*q.x+q.y);
                else if(style>1.5) e=exp2(-5.*r*r)*(1.-smoothstep(.65,1.,r));
                else if(style>.5) e=exp2(-42.*r*r)+.6*exp2(-62.*min(q.x,q.y))*(1.-smoothstep(0.,1.,length(q)));
                else {
                    float width=min(1.,length(float2(ddx(i.uv.x),ddy(i.uv.x))));
                    float inv=rsqrt(1.+2.56*width*width);
                    float rr=r*r*inv*inv;
                    e=(exp2(-9.*rr)+.7*exp2(-55.*rr))*(streak?inv:inv*inv);
                }
                if(streak) e*=(1.-q.y)*smoothstep(0.,.055,q.y);
                return float4(i.tint.rgb*e*i.info.x,0.);
            }
            ENDCG
        }
    }
}
