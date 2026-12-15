const dispatchURL = "https://api.github.com/repos/Zhufacheng/zfc/actions/workflows/update-data.yml/dispatches";

export default {
    async scheduled(event, env) {
        if (!env.GITHUB_DISPATCH_TOKEN) throw new Error("Missing GITHUB_DISPATCH_TOKEN");
        const response = await fetch(dispatchURL, {
            method: "POST",
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
                "Content-Type": "application/json",
                "User-Agent": "zfc-stock-scheduler",
            },
            body: JSON.stringify({ref: "main", inputs: {scheduled: "true"}}),
        });
        if (!response.ok) throw new Error(`GitHub workflow dispatch failed: HTTP ${response.status}`);
        console.log("GitHub accepted dispatch for", new Date(event.scheduledTime).toISOString());
    },
};
