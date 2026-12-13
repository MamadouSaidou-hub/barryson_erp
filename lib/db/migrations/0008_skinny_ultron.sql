CREATE TABLE "bobines_bopp" (
	"id" serial PRIMARY KEY NOT NULL,
	"article_id" integer NOT NULL,
	"numero_lot" text NOT NULL,
	"numero_fournisseur" text NOT NULL,
	"identifiant_interne" text NOT NULL,
	"poids_kg" double precision NOT NULL,
	"metrage_propre" double precision NOT NULL,
	"finition" text NOT NULL,
	"couleur_impression" text,
	"module" text NOT NULL,
	"statut" text DEFAULT 'disponible' NOT NULL,
	"date_reception" text NOT NULL,
	"commentaire" text,
	"created_at" text NOT NULL,
	CONSTRAINT "bobines_bopp_identifiant_interne_unique" UNIQUE("identifiant_interne"),
	CONSTRAINT "bobines_bopp_poids_check" CHECK ("bobines_bopp"."poids_kg" > 0),
	CONSTRAINT "bobines_bopp_metrage_check" CHECK ("bobines_bopp"."metrage_propre" > 0),
	CONSTRAINT "bobines_bopp_finition_check" CHECK ("bobines_bopp"."finition" in ('jaune_transparent','transparent_clair','or_transparent','kaki_simple','imprime')),
	CONSTRAINT "bobines_bopp_couleur_impression_check" CHECK ("bobines_bopp"."couleur_impression" is null or "bobines_bopp"."couleur_impression" in ('rouge','noir','bleu')),
	CONSTRAINT "bobines_bopp_statut_check" CHECK ("bobines_bopp"."statut" in ('disponible','en_fabrication','entamee','epuisee'))
);
--> statement-breakpoint
CREATE TABLE "entrees_directes_produit_fini" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" text NOT NULL,
	"article_id" integer NOT NULL,
	"nombre_cartons" integer NOT NULL,
	"pieces_par_carton" integer NOT NULL,
	"motif" text NOT NULL,
	"statut" text DEFAULT 'en_attente' NOT NULL,
	"saisi_par_id" text NOT NULL,
	"saisi_par_name" text NOT NULL,
	"date_demande" text NOT NULL,
	"valide_par_id" text,
	"valide_par_name" text,
	"date_decision" text,
	"commentaire_decision" text,
	"created_at" text NOT NULL,
	CONSTRAINT "entrees_directes_produit_fini_numero_unique" UNIQUE("numero"),
	CONSTRAINT "entrees_directes_nombre_cartons_check" CHECK ("entrees_directes_produit_fini"."nombre_cartons" > 0),
	CONSTRAINT "entrees_directes_pieces_par_carton_check" CHECK ("entrees_directes_produit_fini"."pieces_par_carton" > 0),
	CONSTRAINT "entrees_directes_statut_check" CHECK ("entrees_directes_produit_fini"."statut" in ('en_attente','validee','rejetee'))
);
--> statement-breakpoint
ALTER TABLE "fabrications" ADD COLUMN "bobine_id" integer;--> statement-breakpoint
ALTER TABLE "fabrications" ADD COLUMN "bobine_premiere_utilisation" boolean;--> statement-breakpoint
ALTER TABLE "bobines_bopp" ADD CONSTRAINT "bobines_bopp_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entrees_directes_produit_fini" ADD CONSTRAINT "entrees_directes_produit_fini_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bobines_bopp_lot_fournisseur_idx" ON "bobines_bopp" USING btree ("numero_lot","numero_fournisseur");--> statement-breakpoint
CREATE INDEX "bobines_bopp_article_idx" ON "bobines_bopp" USING btree ("article_id");--> statement-breakpoint
ALTER TABLE "fabrications" ADD CONSTRAINT "fabrications_bobine_id_bobines_bopp_id_fk" FOREIGN KEY ("bobine_id") REFERENCES "public"."bobines_bopp"("id") ON DELETE restrict ON UPDATE no action;