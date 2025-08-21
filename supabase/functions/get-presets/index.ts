Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    try {
        // Enhanced preset definitions with consistent structure
        const PRESETS_CONFIG = {
            slushwave: {
                description: "The classic slowed, pitched-down, and reverbed sound on a loop.",
                tags: ["slow", "reverb", "dreamy", "vaporwave"]
            },
            vaporwave_dream: {
                description: "Heavy slow + pitch shift + dreamy reverb + low-pass filter for ethereal vibes.",
                tags: ["ethereal", "dreamy", "slow", "atmospheric"]
            },
            lofi_aesthetic: {
                description: "Distortion + high-cut filter + compression for nostalgic lo-fi sound.",
                tags: ["chill", "vinyl", "soft", "nostalgic"]
            },
            ambient_drift: {
                description: "Deep reverb + slow speed + ethereal effects for ambient soundscapes.",
                tags: ["ambient", "ethereal", "spacious", "meditative"]
            },
            nostalgic_haze: {
                description: "Tape saturation + flutter + vintage processing for retro warmth.",
                tags: ["vintage", "warm", "nostalgic", "analog"]
            },
            synthetic_wave: {
                description: "Digital effects + phaser + bright processing for futuristic sounds.",
                tags: ["digital", "bright", "synthetic", "futuristic"]
            },
            nightcore: {
                description: "A faster, higher-pitched version of a track.",
                tags: ["fast", "high-pitch", "energetic", "anime"]
            },
            chopped_and_screwed: {
                description: "An extremely slowed-down version with a prominent tremolo effect.",
                tags: ["slow", "tremolo", "dark", "houston"]
            },
            bass_boost: {
                description: "Applies a significant bass boost.",
                tags: ["bass", "club", "heavy"]
            },
            bass_boost_extreme: {
                description: "Applies an extreme bass boost.",
                tags: ["bass", "extreme", "subwoofer", "shake"]
            }
        };

        // Get environment variables
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');

        // Transform presets to the expected format (name -> description)
        const presetData = {};
        for (const [name, config] of Object.entries(PRESETS_CONFIG)) {
            presetData[name] = config.description;
        }

        // Also fetch any additional presets from database for custom ones
        if (serviceRoleKey && supabaseUrl) {
            try {
                const presetsResponse = await fetch(`${supabaseUrl}/rest/v1/audio_presets?order=name.asc`, {
                    headers: {
                        'Authorization': `Bearer ${serviceRoleKey}`,
                        'apikey': serviceRoleKey,
                        'Content-Type': 'application/json'
                    }
                });

                if (presetsResponse.ok) {
                    const dbPresets = await presetsResponse.json();
                    // Add database presets (these can override built-in ones)
                    for (const preset of dbPresets) {
                        presetData[preset.name] = preset.description;
                    }
                }
            } catch (dbError) {
                console.warn('Could not fetch database presets, using built-in presets only:', dbError);
            }
        }

        const result = {
            data: presetData,
            meta: {
                total_presets: Object.keys(presetData).length,
                updated: new Date().toISOString(),
                version: "2.0_enhanced_consistent_structure"
            }
        };

        return new Response(JSON.stringify(result), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        console.error('Get presets error:', error);

        const errorResponse = {
            error: {
                code: 'GET_PRESETS_FAILED',
                message: error.message
            }
        };

        return new Response(JSON.stringify(errorResponse), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});