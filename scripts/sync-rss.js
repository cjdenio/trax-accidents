import { Database } from "bun:sqlite";

export default {
    async scheduled(controller) {
        const db = new Database(import.meta.dir + "/../database.db");

        const activeAlerts = await fetch(
            "https://api.prod.simplifytransit.com/public/alerts/uta",
        ).then((r) => r.json());

        const railAlerts = activeAlerts.filter((alert) =>
            alert.informed_entity.some(
                (e) =>
                    typeof e.route_short_name === "string" &&
                    e.route_short_name.startsWith("7"),
            ),
        );

        for (const alert of railAlerts) {
            const title =
                alert.header_text.find((t) => t.language === "en")?.text ?? "";
            const description =
                alert.description_text.find((t) => t.language === "en")?.text ??
                "";

            const content = [title.trim(), description.trim()].filter(e => !!e).join("\n\n")

            const result = content.match(
                /(?:train|trax)[- ]v(?:ers[eu]s|s?\.?)?[- ](?:auto|vehicle|car)/i,
            ) ?? content.match(
                /(?:auto|vehicle|car)[- ]v(?:ers[eu]s|s?\.?)?[- ](?:train|trax)/i,
            );

            db.query(
                `INSERT INTO service_alerts (
                                id,
                                date,
                                content,
                                is_collision
                            ) VALUES ($id, $date, $content, $isCollision) ON CONFLICT DO NOTHING`,
            ).run({
                $id: alert.uuid,
                $date: new Date().toISOString(),
                $content: content,
                $isCollision: result !== null,
            });
        }
    },
};
