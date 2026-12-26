import Handlebars from "handlebars";
import { Database } from "bun:sqlite";
import {
    differenceInDays,
    startOfToday,
    startOfDay,
    format,
    subDays,
    getDay,
    startOfMonth,
    addMonths,
} from "date-fns";
import { tz } from "@date-fns/tz";

const db = new Database("database.db");

await Bun.cron("./scripts/sync-rss.js", "*/5 * * * *", "rss-sync");

interface ServiceAlert {
    id: string;
    date: string;
    is_collision: number;
    content: string;
}

Bun.serve({
    routes: {
        "/": async () => {
            const homeTemplate = Handlebars.compile(
                await Bun.file(
                    import.meta.dir + "/templates/home.handlebars",
                ).text(),
            );

            const latestCollision = db
                .query<
                    ServiceAlert,
                    []
                >("SELECT * FROM service_alerts WHERE is_collision ORDER BY date DESC LIMIT 1;")
                .get()!;

            const allCollisions = db
                .query<
                    ServiceAlert,
                    []
                >("SELECT * FROM service_alerts WHERE is_collision ORDER BY date ASC")
                .all();

            let last60Days = new Array<{
                collision: boolean;
                renderedDate: string;
            }>(60).fill({
                collision: false,
                renderedDate: "",
            });

            last60Days = last60Days.map((v, index) => {
                return {
                    ...v,
                    renderedDate: format(
                        subDays(new Date(), index),
                        "LLL d, yyyy",
                        { in: tz("America/Denver") },
                    ),
                };
            });

            const collisionsByWeekday = [0, 0, 0, 0, 0, 0, 0];
            const seenDays: Record<string, boolean> = {};
            const collisionsByMonth: Map<string, number> = new Map();
            let totalCollisions = 0;

            if (allCollisions.length > 0) {
                let month = startOfMonth(allCollisions[0].date, {
                    in: tz("America/Denver"),
                });
                let currentMonth = startOfMonth(new Date(), {
                    in: tz("America/Denver"),
                });

                for (; month <= currentMonth; month = addMonths(month, 1)) {
                    collisionsByMonth.set(month.toISOString(), 0);
                }
            }

            for (const collision of allCollisions) {
                const collisionDay = startOfDay(new Date(collision.date), {
                    in: tz("America/Denver"),
                });

                if (!(collisionDay.toISOString() in seenDays)) {
                    const weekday = getDay(new Date(collision.date), {
                        in: tz("America/Denver"),
                    });

                    collisionsByWeekday[weekday]++;
                    const monthKey = startOfMonth(new Date(collision.date), {
                        in: tz("America/Denver"),
                    }).toISOString();
                    collisionsByMonth.set(
                        monthKey,
                        collisionsByMonth.get(monthKey)! + 1,
                    );
                    totalCollisions++;
                    seenDays[collisionDay.toISOString()] = true;
                }

                const difference = differenceInDays(
                    startOfToday({ in: tz("America/Denver") }),
                    collisionDay,
                );
                if (difference >= 60) {
                    continue;
                }

                last60Days[difference].collision = true;
            }

            last60Days.reverse();
            return new Response(
                homeTemplate({
                    daysSince: differenceInDays(
                        startOfToday({ in: tz("America/Denver") }),
                        startOfDay(new Date(latestCollision.date), {
                            in: tz("America/Denver"),
                        }),
                    ),
                    latestCollision: {
                        ...latestCollision,
                        formattedDate: format(
                            new Date(latestCollision.date),
                            "LLL d, yyyy",
                            { in: tz("America/Denver") },
                        ),
                    },
                    last60Days,
                    collisionsByWeekday: JSON.stringify(collisionsByWeekday),
                    collisionsByMonth: JSON.stringify([
                        ...collisionsByMonth.entries(),
                    ]),
                    totalCollisions,
                    earliestDay: format(allCollisions[0].date, "MMM y", {
                        in: tz("America/Denver"),
                    }),
                }),
                {
                    headers: { "Content-Type": "text/html" },
                },
            );
        },
        "/uta-logo.svg": Bun.file(import.meta.dir + "/public/uta-logo.svg"),
        "/chart.umd.min.js": Bun.file(
            import.meta.dir + "/public/chart.umd.min.js",
        ),
    },
});
