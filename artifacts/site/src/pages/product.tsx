import { FormEvent, useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useGetContent, useGetProduct } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { formatPrice } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { toast } from "sonner";
import { Minus, Plus, Star } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { authApiRequest, useAuth } from "@/lib/auth";

type ProductReview = {
  id: number;
  rating: number;
  title: string;
  body: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  isMine: boolean;
};

type ProductReviews = {
  averageRating: number;
  reviewCount: number;
  reviews: ProductReview[];
};

function RatingStars({
  rating,
  interactive = false,
  onChange,
  size = "md",
}: {
  rating: number;
  interactive?: boolean;
  onChange?: (rating: number) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex items-center gap-1" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <button
          key={value}
          type="button"
          disabled={!interactive}
          onClick={interactive ? () => onChange?.(value) : undefined}
          className={interactive ? "text-black transition-transform hover:scale-110 disabled:cursor-default" : "cursor-default"}
          aria-label={interactive ? `Rate ${value} stars` : undefined}
        >
          <Star
            className={`${size === "sm" ? "w-4 h-4" : "w-5 h-5"} ${value <= rating ? "fill-current" : "fill-transparent"} text-black`}
          />
        </button>
      ))}
    </div>
  );
}

export default function Product() {
  const { id } = useParams();
  const productId = parseInt(id || "0", 10);
  
  const { data: content } = useGetContent();
  const { data: product, isLoading, isError } = useGetProduct(productId);
  const { addItem } = useCart();
  const { user } = useAuth();
  
  const [quantity, setQuantity] = useState(1);
  const [reviews, setReviews] = useState<ProductReviews | null>(null);
  const [rating, setRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    if (!productId) return;
    authApiRequest<ProductReviews>(`/api/products/${productId}/reviews`)
      .then(setReviews)
      .catch(() => setReviews({ averageRating: 0, reviewCount: 0, reviews: [] }));
  }, [productId]);

  useEffect(() => {
    const mine = reviews?.reviews.find((review) => review.isMine);
    if (mine) {
      setRating(mine.rating);
      setReviewTitle(mine.title);
      setReviewBody(mine.body);
    }
  }, [reviews]);

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF7F2]">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-full border-4 border-black border-t-transparent animate-spin"></div>
        </div>
      </div>
    );
  }

  if (isError || !product || !product.active || !product.showInShop) {
    return (
      <div className="min-h-screen w-full flex flex-col bg-[#FAF7F2]">
        <SiteHeader />
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-20 text-center">
          <h1 className="text-3xl font-bold mb-4">Product Not Found</h1>
          <p className="text-black/60 mb-8">This product doesn't exist or is no longer available.</p>
          <Button asChild className="rounded-full bg-black text-white px-8">
            <Link href="/shop">Back to Shop</Link>
          </Button>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const ordersEnabled = content?.ordersEnabled !== false;

  const handleAddToCart = () => {
    if (!ordersEnabled) return;
    addItem(productId, quantity);
    toast.success(`Added ${quantity} to cart`);
  };

  const handleSubmitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) {
      window.location.href = "/account";
      return;
    }
    if (!rating) {
      toast.error("Choose a star rating");
      return;
    }
    if (!reviewBody.trim()) {
      toast.error("Write a review before submitting");
      return;
    }

    setReviewBusy(true);
    try {
      const updated = await authApiRequest<ProductReviews>(`/api/products/${productId}/reviews`, {
        method: "POST",
        body: JSON.stringify({ rating, title: reviewTitle, body: reviewBody }),
      });
      setReviews(updated);
      toast.success("Review saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save your review");
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <div 
      className="min-h-screen w-full flex flex-col font-sans bg-[#FAF7F2]"
      style={{ "--theme-accent": content?.accentColor || "#000" } as React.CSSProperties}
    >
      <SiteHeader />

      {!ordersEnabled && (
        <div className="w-full bg-amber-50 border-b border-amber-200 px-6 py-4 text-center">
          <p className="text-amber-800 font-semibold text-sm uppercase tracking-widest">
            We are not accepting orders at this time. Check back soon!
          </p>
        </div>
      )}

      <main className="flex-1 w-full px-6 py-12 md:py-24">
        <div className="max-w-[1200px] mx-auto flex flex-col md:flex-row gap-12 md:gap-24 items-start">
          <div className="w-full md:w-1/2 bg-white aspect-[3/4] p-8 md:p-16 flex items-center justify-center border border-black/5 sticky top-12">
            <img 
              src={product.imageUrl || "https://placehold.co/800x1200?text=No+Image"} 
              alt={product.name}
              className="w-full h-full object-contain mix-blend-multiply"
            />
          </div>

          <div className="w-full md:w-1/2 flex flex-col pt-8 md:pt-16">
            <Link href="/shop" className="text-sm uppercase tracking-widest font-bold text-black/50 hover:text-black mb-8 transition-colors block">
              ← Back to Shop
            </Link>
            
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight leading-tight mb-4">
              {product.name}
            </h1>
            
            <div className="text-2xl font-medium mb-12">
              {formatPrice(product.priceCents, product.currency)}
            </div>
            
            <div className="text-lg text-black/70 leading-relaxed mb-12 whitespace-pre-wrap font-medium">
              {product.description || "No description provided."}
            </div>

            {!ordersEnabled ? (
              <div className="mt-auto">
                <Button 
                  disabled
                  className="w-full h-14 rounded-none bg-black/10 text-black/40 font-bold uppercase tracking-widest text-sm"
                >
                  Not Available
                </Button>
              </div>
            ) : product.stock > 0 ? (
              <div className="flex flex-col sm:flex-row gap-4 mt-auto">
                <div className="flex items-center border border-black h-14 w-full sm:w-32 bg-white">
                  <button 
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-10 h-full flex items-center justify-center text-black/50 hover:text-black transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="flex-1 text-center font-bold text-lg">{quantity}</span>
                  <button 
                    onClick={() => setQuantity(quantity + 1)}
                    className="w-10 h-full flex items-center justify-center text-black/50 hover:text-black transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                
                <Button 
                  onClick={handleAddToCart}
                  className="flex-1 h-14 rounded-none bg-black hover:bg-[var(--theme-accent)] text-white font-bold uppercase tracking-widest text-sm transition-colors"
                >
                  Add to Cart
                </Button>
              </div>
            ) : (
              <div className="mt-auto">
                <Button 
                  disabled
                  className="w-full h-14 rounded-none bg-black/10 text-black/40 font-bold uppercase tracking-widest text-sm"
                >
                  Out of Stock
                </Button>
              </div>
            )}
            
            <div className="mt-8 pt-8 border-t border-black/10 flex gap-8 text-sm font-medium text-black/50">
              <p>Free shipping on all orders.</p>
              {ordersEnabled && <p>{product.stock} in stock.</p>}
            </div>
          </div>
        </div>

        <section className="max-w-[1200px] mx-auto mt-16 pt-12 border-t border-black/10">
          <div className="grid md:grid-cols-[280px_1fr] gap-10 md:gap-16">
            <div>
              <p className="text-sm uppercase tracking-widest font-bold text-black/50 mb-3">Customer reviews</p>
              <div className="flex items-end gap-3 mb-3">
                <span className="text-5xl font-bold leading-none">
                  {reviews ? reviews.averageRating.toFixed(1) : "0.0"}
                </span>
                <span className="text-black/50 pb-1">/ 5</span>
              </div>
              <RatingStars rating={Math.round(reviews?.averageRating ?? 0)} />
              <p className="text-sm text-black/50 mt-3">
                {reviews?.reviewCount ?? 0} {(reviews?.reviewCount ?? 0) === 1 ? "review" : "reviews"}
              </p>
            </div>

            <div className="space-y-8">
              <form onSubmit={handleSubmitReview} className="bg-white border border-black/10 p-6 md:p-8">
                <h2 className="text-xl font-bold mb-1">
                  {reviews?.reviews.some((review) => review.isMine) ? "Edit your review" : "Write a review"}
                </h2>
                <p className="text-sm text-black/50 mb-5">
                  {user ? "Share your experience with this product." : "Sign in to leave a review."}
                </p>
                <div className="mb-5">
                  <p className="text-sm font-bold mb-2">Your rating</p>
                  <RatingStars rating={rating} interactive onChange={setRating} />
                </div>
                <div className="space-y-4">
                  <input
                    value={reviewTitle}
                    onChange={(event) => setReviewTitle(event.target.value)}
                    maxLength={100}
                    placeholder="Review title (optional)"
                    className="w-full h-12 border border-black/15 px-4 bg-[#FAF7F2] outline-none focus:border-black"
                  />
                  <Textarea
                    value={reviewBody}
                    onChange={(event) => setReviewBody(event.target.value)}
                    maxLength={2000}
                    rows={5}
                    placeholder="Tell others what you liked or what could be better..."
                    className="rounded-none border-black/15 bg-[#FAF7F2] resize-y"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={reviewBusy}
                  className="mt-5 h-12 rounded-none bg-black hover:bg-[var(--theme-accent)] text-white px-8 font-bold uppercase tracking-widest text-sm"
                >
                  {reviewBusy ? "Saving..." : user ? "Submit review" : "Sign in to review"}
                </Button>
              </form>

              <div className="space-y-4">
                {reviews?.reviews.map((review) => (
                  <article key={review.id} className="bg-white border border-black/10 p-6 md:p-8">
                    <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
                      <div>
                        <RatingStars rating={review.rating} size="sm" />
                        {review.title && <h3 className="font-bold text-lg mt-3">{review.title}</h3>}
                      </div>
                      {review.isMine && (
                        <span className="text-xs uppercase tracking-widest font-bold text-black/50">Your review</span>
                      )}
                    </div>
                    <p className="text-black/70 leading-relaxed whitespace-pre-wrap">{review.body}</p>
                    <p className="mt-5 text-sm font-medium text-black/50">
                      {review.authorName} · {new Date(review.createdAt).toLocaleDateString()}
                    </p>
                  </article>
                ))}
                {reviews && reviews.reviewCount === 0 && (
                  <div className="border border-black/10 bg-white p-8 text-center text-black/50">
                    Be the first to review this product.
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
