Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    console.log('Test upload function called:', {
        method: req.method,
        url: req.url,
        headers: Object.fromEntries(req.headers.entries())
    });

    try {
        let requestBody = null;
        
        if (req.method === 'POST') {
            try {
                requestBody = await req.json();
                console.log('Request body received:', requestBody);
            } catch (parseError) {
                console.error('Failed to parse JSON:', parseError);
                return new Response(JSON.stringify({
                    error: {
                        code: 'INVALID_JSON',
                        message: 'Failed to parse request body as JSON'
                    }
                }), {
                    status: 400,
                    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
                });
            }
        }

        const response = {
            success: true,
            message: 'Test upload function working correctly',
            timestamp: new Date().toISOString(),
            receivedData: requestBody
        };

        console.log('Returning success response:', response);

        return new Response(JSON.stringify(response), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        console.error('Unexpected error:', error);
        
        return new Response(JSON.stringify({
            error: {
                code: 'INTERNAL_ERROR',
                message: error.message
            }
        }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
