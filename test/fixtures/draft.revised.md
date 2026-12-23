# Moving our recordings to shared storage

Hi all, here is an update on the storage migration. We have copied most of the recordings from the lab server to the shared drive, and the remaining files should be copied by the end of next week. Please do not delete anything from the lab server until I confirm that the copy is complete.

During the copy, we found that some of the older sessions are missing metadata. This is a problem because the analysis scripts use the metadata to match each recording to an animal. I fixed some of them by hand, but I need help with the rest from the people who ran the experiments.

If you ran any sessions before 2022, please look at the list I shared and fill in the missing fields. Let me know if you have any questions.

Once everything is in place, we will switch the analysis scripts over to the new location. The old paths will keep working for one month. After that, any script that still uses them will fail, so please update your own scripts before then.
