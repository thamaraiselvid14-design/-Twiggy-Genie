import React from 'react';
import { Link } from 'react-router-dom';
import { Star, Clock, ShieldCheck, MapPin, Utensils } from 'lucide-react';
import { getCuisineImage, formatPriceBand } from '../utils/foodMedia.js';

export default function RestaurantCard({ restaurant }) {
  const r = restaurant;
  return (
    <Link
      to={`/restaurants/${r.id}`}
      className="group rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-card hover:border-brand-orange/50 transition flex flex-col"
    >
      <div className="relative h-40 overflow-hidden bg-stone-100">
        <img
          src={getCuisineImage(r.cuisine)}
          alt={r.cuisine}
          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
        />
        <span
          className={`absolute top-3 right-3 px-2.5 py-0.5 rounded-full text-[11px] font-bold shadow-sm ${
            r.is_open ? 'bg-emerald-600 text-white' : 'bg-stone-800 text-white'
          }`}
        >
          {r.is_open ? 'OPEN' : 'CLOSED'}
        </span>
        {r.min_dish_price && (
          <span className="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-lg bg-brand-dark/80 backdrop-blur-sm text-white text-[11px] font-semibold">
            From ₹{r.min_dish_price}
          </span>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display font-bold text-base text-brand-ink leading-snug group-hover:text-brand-orange transition">
              {r.name}
            </h3>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
              <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
              {r.rating}
            </span>
          </div>
          <p className="text-xs text-brand-muted mt-1 flex items-center gap-1.5">
            <Utensils className="h-3 w-3" /> {r.cuisine} · {formatPriceBand(r.price_band)}
          </p>
        </div>

        <div className="flex items-center justify-between text-xs text-brand-muted pt-2.5 border-t border-stone-100">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-brand-orange" />
            {r.estimated_eta_minutes}m{r.eta_is_estimated ? '*' : ''}
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            {r.safe_matching_dish_count} safe
          </span>
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            {r.city}
          </span>
        </div>
      </div>
    </Link>
  );
}
