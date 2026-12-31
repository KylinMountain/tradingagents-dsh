// The review of a person's trades is the service's work: POST /v1/review. It is sent the trades and nothing else of
// them: the day, the stock's code, the side, the price and the shares of each; no name, no note, no fee and nothing of
// where a row came from. The route is not open yet, so every refusal is the one answer that it is not; only a service
// that cannot be reached is told apart from it.
export const reviewPath='/v1/review'
/** What is sent, and all that is. */
export const reviewBody=rows=>({trades:rows.map(({date,code,side,price,shares})=>({date,code,side,price,shares}))})

/**
 * @param request(body,signal)  -> the service's answer; throws with a code when it refuses or cannot be reached
 * @returns review(rows,signal) -> {ok:true,open:true,review} with the answer as it came, {ok:true,open:false} while the route is not open,
 *   or {ok:false,code} with REVIEW_NO_TRADES or REVIEW_UNAVAILABLE
 */
export function reviewClient(request){
  return async function review(rows,signal){
    if(!rows.length)return {ok:false,code:'REVIEW_NO_TRADES'}
    try{
      const answer=await request(reviewBody(rows),signal)
      return answer!==null&&typeof answer==='object'?{ok:true,open:true,review:answer}:{ok:true,open:false}
    }catch(error){return error?.code==='CLOUD_UNAVAILABLE'?{ok:false,code:'REVIEW_UNAVAILABLE'}:{ok:true,open:false}}
  }
}
