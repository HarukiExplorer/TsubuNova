// Read-only check using the base branch's policy. The PR author, reviewer
// and run initiator are separate identities. Never use github.actor here.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function ownerApproved(event,getPage) {
  const owner=event.repository?.owner,pr=event.pull_request;
  if(owner?.type!=='User'||!Number.isSafeInteger(owner.id)||owner.id<=0||
     !Number.isSafeInteger(pr?.number)||pr.number<1||!/^[0-9a-f]{40}$/.test(pr.head?.sha??'')) return false;
  if(pr.user?.type==='User'&&pr.user.id===owner.id) return true;
  let decision;
  for(let page=1; ;page++) {
    const reviews=await getPage(page);
    if(!Array.isArray(reviews)) throw Error('Could not load pull request reviews.');
    // The reviews API returns chronological order. A later comment does
    // not revoke an approval, but a dismissal or request for changes does.
    for(const review of reviews) {
      if(review.user?.id===owner.id&&review.user.type==='User'&&
        ['APPROVED','CHANGES_REQUESTED','DISMISSED'].includes(review.state)) decision=review;
    }
    if(reviews.length<100) break;
  }
  return decision?.state==='APPROVED'&&decision.commit_id===pr.head.sha;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
  const repo=process.env.GITHUB_REPOSITORY;
  if(!process.env.GH_TOKEN||!repo||repo!==event.repository?.full_name) throw Error('Missing repository verification context.');
  const accepted=await ownerApproved(event,async page=>{
    const response=await fetch('https://api.github.com/repos/'+repo+'/pulls/'+event.pull_request.number+'/reviews?per_page=100&page='+page,{
      redirect:'error',headers:{authorization:'Bearer '+process.env.GH_TOKEN,accept:'application/vnd.github+json'}
    });
    if(!response.ok) throw Error('Could not read pull request reviews ('+response.status+').');
    return response.json();
  });
  if(!accepted) {
    console.error('The repository owner must approve the latest commit on GitHub before this pull request can merge.');
    process.exitCode=1;
  }
}
