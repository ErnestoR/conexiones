# Deploying

Merging a pull request into `main` deploys the site by itself: [deploy.yml](../.github/workflows/deploy.yml) builds it, runs the full tests on that build and publishes it to GitHub Pages. If a test fails, nothing is published and the live site stays as it was. Why it works this way: [record 0010](./adr/0010-full-tests-block-the-deploy-not-the-merge.md).

A newer merge cancels a deploy that is still building or testing, and only the new one goes on. A deploy that is already publishing ends first, and the new one follows ([record 0013](./adr/0013-a-newer-push-replaces-a-deploy-until-it-publishes.md)). So a cancelled deploy with a newer one after it is not a failure.

## Publish although a test fails

For a flaky test that holds back a puzzle whose day is about to start:

1. On GitHub, open **Actions → Deploy to GitHub Pages → Run workflow**.
2. Tick **Publish without the full tests** and confirm. No merge cancels this run.
3. If another deploy is running, this one waits for it. In a hurry, cancel the other one, but only while it builds or tests. If it has reached `deploy`, let it end: that takes about a minute.
4. Merge nothing until it has finished. It publishes the newest `main`, so it would take that change along untested.

## Retry a failed deploy

Open the failed run and choose **Re-run all jobs**. "Re-run failed jobs" keeps the old build, which can be out of date by then, so the workflow refuses it.
