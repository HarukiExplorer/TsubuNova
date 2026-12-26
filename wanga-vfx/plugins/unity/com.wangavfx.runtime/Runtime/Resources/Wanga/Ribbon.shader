// Wanga/Ribbon — plasma ribbons, branching lightning beams and orbital arcs.
// Geometry comes from runtime trail points expanded into camera-facing strips on the CPU.
// Compatible with URP, HDRP and the Built-in Render Pipeline (one SubShader per pipeline).
Shader "Wanga/Ribbon"
{
    Properties
    {
        _Intensity ("HDR Intensity", Range(0, 8)) = 1
        [Enum(UnityEngine.Rendering.BlendMode)] _SrcBlend ("Src Blend", Float) = 1
        [Enum(UnityEngine.Rendering.BlendMode)] _DstBlend ("Dst Blend", Float) = 1
    }

    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" "RenderPipeline"="UniversalPipeline" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        ZTest LEqual
        Cull Off
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "WangaRibbonPass.cginc"
            ENDCG
        }
    }

    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="HDUnlitShader" "IgnoreProjector"="True" "RenderPipeline"="HDRenderPipeline" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        ZTest LEqual
        Cull Off
        Pass
        {
            Tags { "LightMode"="ForwardOnly" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "WangaRibbonPass.cginc"
            ENDCG
        }
    }

    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" "IgnoreProjector"="True" "RenderPipeline"="" }
        Blend [_SrcBlend] [_DstBlend]
        ZWrite Off
        ZTest LEqual
        Cull Off
        Pass
        {
            Tags { "LightMode"="Always" }
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "WangaRibbonPass.cginc"
            ENDCG
        }
    }
    Fallback Off
}
