Shader "TsubuNova/Particle"
{
    Properties
    {
        [NoScaleOffset] _TsubuNovaVolume ("Volume atlas", 2D) = "white" {}
        [HideInInspector] _TsubuNovaContact ("Contact distance (m)", Float) = 0
        [HideInInspector] _TsubuNovaResponse ("RGB gain and coverage", Vector) = (1,1,1,1)
    }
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
            #include "TsubuNovaSprite.cginc"
            sampler2D _TsubuNovaVolume;

            sampler2D _TsubuNovaScene;
            UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);
            float _TsubuNovaContact;
            float _TsubuNovaSlope;
            float4 _TsubuNovaResponse;
            struct Input {
                float4 pos : POSITION;
                float2 uv : TEXCOORD0;
                float2 info : TEXCOORD1;
                float4 tint : COLOR;
            };
            struct Output {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                float energy : TEXCOORD1;
                // Keep the packed type and phase constant across the primitive.
                nointerpolation float style : TEXCOORD4;
                float4 tint : COLOR;
                float4 screenPos : TEXCOORD2;
                float4 depthPos : TEXCOORD3;
            };
            Output vert(Input v) {
                Output o;
                o.pos=UnityObjectToClipPos(v.pos);
                o.screenPos=ComputeGrabScreenPos(o.pos);
                o.depthPos=ComputeScreenPos(o.pos);
                o.depthPos.z=-UnityObjectToViewPos(v.pos).z;
                o.uv=v.uv; o.energy=v.info.x; o.style=v.info.y; o.tint=v.tint;
                return o;
            }
            float4 frag(Output i) : SV_Target {
                float4 response=_TsubuNovaResponse;
                if(_TsubuNovaContact>0. && (i.style<8. || i.style>=61.)) {
                    float raw=SAMPLE_DEPTH_TEXTURE_PROJ(_CameraDepthTexture,UNITY_PROJ_COORD(i.depthPos));
                    float z=LinearEyeDepth(raw);
                    #if defined(UNITY_REVERSED_Z)
                    raw=1.-raw;
                    #endif
                    if(unity_OrthoParams.w>.5) z=lerp(_ProjectionParams.y,_ProjectionParams.z,raw);
                    response*=smoothstep(0.,_TsubuNovaContact,z-i.depthPos.z);
                }
                if(i.style>=62.) return response*fxSlice(float3(i.uv,i.energy),i.tint.rgb,(i.style-62.)*(30./.875),_TsubuNovaVolume);
                if(i.style>=8.) {
                    float4 f=response*fxSurface(i.uv.x,i.uv.y,i.style,i.energy,i.tint.r,i.tint.g,i.tint.b,_TsubuNovaSlope);
                    if(i.style<9.) {
                        float d=length(i.uv);
                        float k=_TsubuNovaResponse.a*(1.-smoothstep(.33,1.,d))*smoothstep(.20,.26,d);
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
                return response*fxSprite(i.uv,float2(i.energy,i.style),i.tint.rgb);
            }
            ENDCG
        }
    }
}
