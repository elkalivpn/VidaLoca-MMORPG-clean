#include "Gameplay/VidaLocaGameMode.h"
#include "AI/VidaLocaUrbanDirector.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/GameInstance.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/PlayerStart.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
#include "Gameplay/VidaLocaPlayerController.h"
#include "Gameplay/VidaLocaPoiActor.h"
#include "Gameplay/VidaLocaSecretDiscovery.h"
#include "Gameplay/VidaLocaVehiclePawn.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "Misc/PackageName.h"
#include "Misc/Parse.h"
#include "Misc/Paths.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "Network/VidaLocaRealtimeSubsystem.h"
#include "UI/VidaLocaHUD.h"
#include "WheeledVehiclePawn.h"

AVidaLocaGameMode::AVidaLocaGameMode()
{
	PrimaryActorTick.bCanEverTick = true;
	DefaultPawnClass = AVidaLocaCharacter::StaticClass();
	RemotePlayerClass = AVidaLocaCharacter::StaticClass();
	PlayerControllerClass = AVidaLocaPlayerController::StaticClass();
	HUDClass = AVidaLocaHUD::StaticClass();
}

void AVidaLocaGameMode::BeginPlay()
{
	Super::BeginPlay();

	if (FParse::Param(FCommandLine::Get(), TEXT("VidaLocaProGamerTest")))
	{
		bProGamerTestActive = true;
		ProGamerStage = 0;
		ProGamerStageStartSec = FPlatformTime::Seconds();
		ProGamerFrameTimesMs.Reserve(600);
		UE_LOG(LogTemp, Warning, TEXT("[ProGamerTest] Native live GPU playtest ENABLED on level %s"), *UGameplayStatics::GetCurrentLevelName(this, true));
	}

	if (UGameInstance* GI = GetGameInstance())
	{
		UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>();
		UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>();

		if (Api)
		{
			Api->OnManifestLoaded.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleManifestLoaded);
			Api->OnAuthCompleted.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleAuthCompleted);
			Api->OnProfileUpdated.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleProfileUpdated);
			Api->OnApiActionResult.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleApiActionResult);
			Api->FetchManifest();
		}

		if (Rt)
		{
			Rt->OnWorldSnapshot.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleWorldSnapshot);
			Rt->OnPlayerLeft.AddUniqueDynamic(this, &AVidaLocaGameMode::HandlePlayerLeft);
			Rt->OnCombatShot.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleCombatShot);
			Rt->OnCombatDamaged.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleCombatDamaged);
			Rt->OnWorldEvent.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleWorldEvent);
			Rt->OnChatMessage.AddUniqueDynamic(this, &AVidaLocaGameMode::HandleChatMessage);
		}

		// Re-hydrate WS and street state after OpenLevel travel if already authenticated
		if (Api && !Api->GetAccessToken().IsEmpty())
		{
			if (Rt && !Rt->IsConnected())
			{
				Rt->Connect(Api->GetAccessToken());
			}
			Api->FetchStreetState();
		}
	}

	if (UWorld* World = GetWorld())
	{
		bool bHasDirector = false;
		for (TActorIterator<AVidaLocaUrbanDirector> It(World); It; ++It)
		{
			bHasDirector = true;
			break;
		}
		if (!bHasDirector)
		{
			FActorSpawnParameters Params;
			Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
			World->SpawnActor<AVidaLocaUrbanDirector>(AVidaLocaUrbanDirector::StaticClass(), FVector::ZeroVector, FRotator::ZeroRotator, Params);
		}

		// Guarantee a drivable hero vehicle near spawn on outdoor maps (skip Casino interior)
		const FString CurrentLevelName = UGameplayStatics::GetCurrentLevelName(this, true);
		if (!CurrentLevelName.Contains(TEXT("Casino"), ESearchCase::IgnoreCase))
		{
			FVector SpawnOrigin = FVector::ZeroVector;
			FRotator SpawnRot = FRotator::ZeroRotator;
			for (TActorIterator<APlayerStart> StartIt(World); StartIt; ++StartIt)
			{
				SpawnOrigin = StartIt->GetActorLocation();
				SpawnRot = StartIt->GetActorRotation();
				break;
			}

			bool bHasNearbyVehicle = false;
			constexpr float SearchRadiusCm = 2500.0f;
			const float SearchRadiusSq = SearchRadiusCm * SearchRadiusCm;
			for (TActorIterator<AWheeledVehiclePawn> VehIt(World); VehIt; ++VehIt)
			{
				if (IsValid(*VehIt) && FVector::DistSquared(SpawnOrigin, VehIt->GetActorLocation()) <= SearchRadiusSq)
				{
					bHasNearbyVehicle = true;
					break;
				}
			}

			if (!bHasNearbyVehicle)
			{
				UClass* VehicleClassToSpawn = nullptr;
				static const TCHAR* VehicleBpCandidates[] = {
					TEXT("/Game/CitySampleVehicles/vehicle07_Car/BP_vehicle07_Car.BP_vehicle07_Car_C"),
					TEXT("/Game/CitySampleVehicles/vehicle12_Car/BP_vehicle12_Car.BP_vehicle12_Car_C"),
				};
				for (const TCHAR* CandidatePath : VehicleBpCandidates)
				{
					const FString PackagePath = FPackageName::ObjectPathToPackageName(FString(CandidatePath));
					if (!FPackageName::DoesPackageExist(PackagePath))
					{
						continue;
					}
					if (UClass* LoadedVehClass = LoadClass<AWheeledVehiclePawn>(nullptr, CandidatePath))
					{
						VehicleClassToSpawn = LoadedVehClass;
						break;
					}
				}
				if (!VehicleClassToSpawn)
				{
					VehicleClassToSpawn = AVidaLocaVehiclePawn::StaticClass();
				}

				FVector DesiredLoc = SpawnOrigin + FVector(450.0f, 320.0f, 60.0f);
				FHitResult GroundHit;
				FCollisionQueryParams TraceParams(SCENE_QUERY_STAT(VidaLocaHeroVehSpawn), false);
				if (World->LineTraceSingleByChannel(GroundHit, DesiredLoc + FVector(0.0f, 0.0f, 300.0f), DesiredLoc - FVector(0.0f, 0.0f, 600.0f), ECC_Visibility, TraceParams))
				{
					DesiredLoc.Z = GroundHit.ImpactPoint.Z + 60.0f;
				}

				FActorSpawnParameters VehParams;
				VehParams.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
				AWheeledVehiclePawn* SpawnedVeh = World->SpawnActor<AWheeledVehiclePawn>(VehicleClassToSpawn, DesiredLoc, FRotator(0.0f, SpawnRot.Yaw, 0.0f), VehParams);
				UE_LOG(LogTemp, Log, TEXT("[VidaLocaGameMode] Spawned hero vehicle %s (%s) at %s"), *GetNameSafe(SpawnedVeh), *GetNameSafe(VehicleClassToSpawn), *DesiredLoc.ToString());
			}
		}
	}
}

AVidaLocaHUD* AVidaLocaGameMode::ResolvePrimaryHud() const
{
	if (UWorld* World = GetWorld())
	{
		if (APlayerController* PC = World->GetFirstPlayerController())
		{
			return Cast<AVidaLocaHUD>(PC->GetHUD());
		}
	}
	return nullptr;
}

void AVidaLocaGameMode::TravelToDistrictMap(const FString& ZoneId)
{
	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	if (!Api)
	{
		return;
	}

	const FString TargetMapPath = Api->ResolveMapPathForZone(ZoneId);
	const FString CurrentLevel = UGameplayStatics::GetCurrentLevelName(this, true);
	const FString TargetShortName = FPackageName::GetShortName(TargetMapPath);

	if (CurrentLevel == TargetShortName)
	{
		return;
	}

	if (FPackageName::DoesPackageExist(TargetMapPath))
	{
		UGameplayStatics::OpenLevel(this, FName(*TargetShortName));
	}
	else if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->PushNarrativeFeed(FString::Printf(TEXT("Distrito activo: %s (mapa %s listo tras build UE5)"), *ZoneId, *TargetShortName));
	}
}

void AVidaLocaGameMode::HandleProfileUpdated(const FVidaLocaPlayerProfile& Profile)
{
	if (UGameInstance* GI = GetGameInstance())
	{
		UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>();
		UVidaLocaRealtimeSubsystem* Rt = GI->GetSubsystem<UVidaLocaRealtimeSubsystem>();
		if (Api && !Api->GetAccessToken().IsEmpty())
		{
			if (Rt && !Rt->IsConnected())
			{
				Rt->Connect(Api->GetAccessToken());
			}
			Api->FetchStreetState();
		}
	}

	if (!Profile.LocationId.IsEmpty())
	{
		TravelToDistrictMap(Profile.LocationId);
	}
}

void AVidaLocaGameMode::HandleManifestLoaded(const FVidaLocaClientManifest& Manifest)
{
	UWorld* World = GetWorld();
	if (!World)
	{
		return;
	}

	TSet<FString> ExistingPois;
	for (TActorIterator<AVidaLocaPoiActor> It(World); It; ++It)
	{
		ExistingPois.Add((*It)->PoiId);
	}

	for (const FVidaLocaDistrictPoi& Poi : Manifest.VerticalSlicePois)
	{
		if (Poi.PoiId.IsEmpty() || ExistingPois.Contains(Poi.PoiId))
		{
			continue;
		}
		FActorSpawnParameters Params;
		Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
		if (AVidaLocaPoiActor* SpawnedPoi = World->SpawnActor<AVidaLocaPoiActor>(AVidaLocaPoiActor::StaticClass(), Poi.WorldLocationCm, FRotator::ZeroRotator, Params))
		{
			SpawnedPoi->ConfigureFromManifest(Poi);
		}
	}
}

void AVidaLocaGameMode::HandleAuthCompleted(bool bSuccess, const FString& ErrorMessage)
{
	UGameInstance* GI = GetGameInstance();
	UVidaLocaApiSubsystem* Api = GI ? GI->GetSubsystem<UVidaLocaApiSubsystem>() : nullptr;
	UVidaLocaRealtimeSubsystem* Rt = GI ? GI->GetSubsystem<UVidaLocaRealtimeSubsystem>() : nullptr;
	AVidaLocaHUD* HUD = ResolvePrimaryHud();

	if (bSuccess && Api)
	{
		if (Rt && !Rt->IsConnected())
		{
			Rt->Connect(Api->GetAccessToken());
		}
		Api->FetchStreetState();
		if (HUD)
		{
			const FVidaLocaPlayerProfile& Profile = Api->GetCachedProfile();
			const FString ZoneLabel = Profile.LocationId.IsEmpty() ? TEXT("madrid_centro") : Profile.LocationId;
			HUD->PushNarrativeFeed(FString::Printf(TEXT("Conectado como %s · %s"), *Profile.DisplayName, *ZoneLabel));
		}
	}
	else if (HUD)
	{
		HUD->PushNarrativeFeed(FString::Printf(TEXT("Error de acceso: %s"), *ErrorMessage), true);
	}
}

void AVidaLocaGameMode::HandleApiActionResult(const FString&, bool bSuccess, const FString& Message)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		if (!Message.IsEmpty())
		{
			HUD->PushNarrativeFeed(Message, !bSuccess);
		}
	}
}

void AVidaLocaGameMode::HandleWorldSnapshot(const TArray<FVidaLocaRemotePlayer>& Players)
{
	UWorld* World = GetWorld();
	if (!World || !RemotePlayerClass)
	{
		return;
	}

	for (const FVidaLocaRemotePlayer& Remote : Players)
	{
		if (Remote.PlayerId.IsEmpty())
		{
			continue;
		}

		TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(Remote.PlayerId);
		AVidaLocaCharacter* Proxy = Found ? Found->Get() : nullptr;

		if (!IsValid(Proxy))
		{
			FActorSpawnParameters Params;
			Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AdjustIfPossibleButAlwaysSpawn;
			Proxy = World->SpawnActor<AVidaLocaCharacter>(
				RemotePlayerClass,
				Remote.Location,
				FRotator(0.0f, Remote.YawDegrees, 0.0f),
				Params);
			if (Proxy)
			{
				Proxy->ConfigureAsRemoteProxy(Remote.PlayerId, Remote.DisplayName);
				RemoteProxies.Add(Remote.PlayerId, Proxy);
			}
		}

		if (IsValid(Proxy))
		{
			Proxy->SetRemoteTargetState(Remote);
		}
	}
}

void AVidaLocaGameMode::HandlePlayerLeft(const FString& PlayerId)
{
	if (TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(PlayerId))
	{
		if (IsValid(Found->Get()))
		{
			Found->Get()->Destroy();
		}
		RemoteProxies.Remove(PlayerId);
	}
}

void AVidaLocaGameMode::HandleCombatShot(const FVidaLocaCombatShot& Shot)
{
	if (TObjectPtr<AVidaLocaCharacter>* Found = RemoteProxies.Find(Shot.PlayerId))
	{
		if (IsValid(Found->Get()))
		{
			Found->Get()->SpawnRemoteShotEffects(Shot);
		}
	}
}

void AVidaLocaGameMode::HandleCombatDamaged(const FVidaLocaCombatDamage& DamageEvent)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		const FString Text = !DamageEvent.Narrative.IsEmpty()
			? DamageEvent.Narrative
			: FString::Printf(TEXT("Impacto -%d HP"), DamageEvent.Damage);
		HUD->PushNarrativeFeed(Text, DamageEvent.bKnockout);
	}
}

void AVidaLocaGameMode::HandleWorldEvent(const FVidaLocaWorldEvent& EventData)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->SetWorldEventBanner(EventData);
	}
}

void AVidaLocaGameMode::HandleChatMessage(const FString& SenderName, const FString& Message, const FString& Channel)
{
	if (AVidaLocaHUD* HUD = ResolvePrimaryHud())
	{
		HUD->PushChatEntry(SenderName, Message, Channel);
	}
}

void AVidaLocaGameMode::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (bProGamerTestActive)
	{
		StepProGamerTest(DeltaSeconds);
	}
}

void AVidaLocaGameMode::RecordProGamerCheck(const FString& Name, bool bPass, const FString& Detail)
{
	const FString SafeDetail = Detail.Replace(TEXT("\\"), TEXT("\\\\")).Replace(TEXT("\""), TEXT("'"));
	ProGamerChecksJson.Add(FString::Printf(
		TEXT("{\"name\":\"%s\",\"pass\":%s,\"detail\":\"%s\"}"),
		*Name,
		bPass ? TEXT("true") : TEXT("false"),
		*SafeDetail));
	UE_LOG(LogTemp, Warning, TEXT("[ProGamerTest] %s -> %s (%s)"), *Name, bPass ? TEXT("PASS") : TEXT("FAIL"), *Detail);
}

void AVidaLocaGameMode::StepProGamerTest(float DeltaSeconds)
{
	ProGamerFrameTimesMs.Add(DeltaSeconds * 1000.0f);
	const double Elapsed = FPlatformTime::Seconds() - ProGamerStageStartSec;

	UWorld* World = GetWorld();
	APlayerController* PC = World ? World->GetFirstPlayerController() : nullptr;
	AVidaLocaCharacter* Char = PC ? Cast<AVidaLocaCharacter>(PC->GetPawn()) : nullptr;
	AVidaLocaHUD* HUD = ResolvePrimaryHud();

	if (ProGamerStage == 0)
	{
		if (Elapsed < 1.5) return;
		if (!Char || !HUD)
		{
			RecordProGamerCheck(TEXT("SpawnAndHud"), false, TEXT("Missing player character or HUD"));
			WriteProGamerReportAndQuit();
			return;
		}
		const bool bHasMesh = Char->GetMesh() && Char->GetMesh()->GetSkeletalMeshAsset() != nullptr;
		const FString MeshName = bHasMesh ? Char->GetMesh()->GetSkeletalMeshAsset()->GetName() : TEXT("NONE");
		RecordProGamerCheck(
			TEXT("ThirdPersonCameraAndMesh"),
			Char->CameraBoom != nullptr && Char->FollowCamera != nullptr && bHasMesh,
			FString::Printf(TEXT("Arm=%.0f Mesh=%s Visible=%d"), Char->DefaultArmLength, *MeshName, Char->GetMesh() && Char->GetMesh()->IsVisible() ? 1 : 0));
		ProGamerStage = 1;
		ProGamerStageStartSec = FPlatformTime::Seconds();
		return;
	}

	if (ProGamerStage == 1)
	{
		if (Elapsed < 0.8 || !Char) return;
		const float StaminaBefore = Char->Stamina;
		Char->PerformMeleeLight();
		const float StaminaAfterLight = Char->Stamina;
		Char->PerformMeleeHeavyKick();
		Char->PerformDodgeOrBlock(true);
		Char->PerformDodgeOrBlock(false);
		RecordProGamerCheck(
			TEXT("MeleeCombatAndStamina"),
			StaminaAfterLight < StaminaBefore,
			FString::Printf(TEXT("Stamina %.1f->%.1f Combo=%d"), StaminaBefore, Char->Stamina, Char->MeleeComboStep));

		Char->EquipWeaponSlot(1);
		const int32 AmmoBefore = Char->CurrentAmmo;
		const float BloomBefore = Char->CurrentBloomDeg;
		Char->FireEquippedWeapon();
		const bool bShotWorked = (Char->CurrentAmmo == AmmoBefore - 1) && (Char->CurrentBloomDeg >= BloomBefore);
		Char->ReloadEquippedWeapon();
		RecordProGamerCheck(
			TEXT("BallisticsAndReload"),
			bShotWorked,
			FString::Printf(TEXT("Slot1 Ammo %d->%d Bloom %.2f->%.2f EST=%.0f MAN=%.0f"), AmmoBefore, Char->CurrentAmmo, BloomBefore, Char->CurrentBloomDeg, Char->ActiveStability, Char->ActiveHandling));

		Char->EquipWeaponSlot(4);
		RecordProGamerCheck(
			TEXT("ArsenalSwitchShotgun"),
			Char->EquippedWeaponType == TEXT("SHOTGUN"),
			FString::Printf(TEXT("Equipped=%s Type=%s"), *Char->EquippedWeaponName, *Char->EquippedWeaponType));

		ProGamerStage = 2;
		ProGamerStageStartSec = FPlatformTime::Seconds();
		return;
	}

	if (ProGamerStage == 2)
	{
		if (Elapsed < 0.6 || !Char) return;
		const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);
		UVidaLocaExplorationSubsystem* Expl = GetGameInstance() ? GetGameInstance()->GetSubsystem<UVidaLocaExplorationSubsystem>() : nullptr;
		float PctBefore = 0.0f, PctAfter = 0.0f;
		if (Expl)
		{
			PctBefore = Expl->GetExploredPercent(LevelName);
			Expl->RevealAroundLocation(LevelName, Char->GetActorLocation(), 950.0f);
			Expl->RevealAroundLocation(LevelName, Char->GetActorLocation() + FVector(1600.0f, 1200.0f, 0.0f), 950.0f);
			PctAfter = Expl->GetExploredPercent(LevelName);
		}
		RecordProGamerCheck(
			TEXT("FogOfWarExploration"),
			PctAfter > 0.0f,
			FString::Printf(TEXT("Level=%s Explored %.1f%%->%.1f%%"), *LevelName, PctBefore, PctAfter));

		Char->UnlockLegendaryWeapon(TEXT("El Cid .500 Legendaria"), 0.0f);
		RecordProGamerCheck(
			TEXT("LegendarySecretUnlock"),
			Char->EquippedWeaponType == TEXT("LEGENDARY"),
			FString::Printf(TEXT("Active=%s Dmg=%d"), *Char->EquippedWeaponName, Char->WeaponDamage));

		ProGamerStage = 3;
		ProGamerStageStartSec = FPlatformTime::Seconds();
		return;
	}

	if (ProGamerStage == 3)
	{
		if (Elapsed < 0.6 || !Char || !HUD) return;
		HUD->TogglePhonePanel();
		const bool bOpened = HUD->IsPhoneVisible();
		HUD->SetPhoneScreen(EVidaLocaPhoneScreen::MapGps);
		const bool bMapOk = (HUD->GetPhoneScreen() == EVidaLocaPhoneScreen::MapGps);
		HUD->SetPhoneScreen(EVidaLocaPhoneScreen::Settings);
		const bool bSetOk = (HUD->GetPhoneScreen() == EVidaLocaPhoneScreen::Settings);
		HUD->TogglePhonePanel();
		const bool bClosed = !HUD->IsPhoneVisible();
		RecordProGamerCheck(
			TEXT("DiegeticSmartphoneOS"),
			bOpened && bMapOk && bSetOk && bClosed,
			FString::Printf(TEXT("open=%d map=%d settings=%d close=%d"), bOpened ? 1 : 0, bMapOk ? 1 : 0, bSetOk ? 1 : 0, bClosed ? 1 : 0));

		int32 Slots = 0, BJ = 0, Rou = 0, Poker = 0, Doors = 0, Cars = 0, Secrets = 0;
		AVidaLocaCasinoStation* FirstPlayable = nullptr;
		for (TActorIterator<AVidaLocaCasinoStation> It(World); It; ++It)
		{
			switch (It->StationType)
			{
			case EVidaLocaCasinoStationType::SlotMachine: ++Slots; if (!FirstPlayable) FirstPlayable = *It; break;
			case EVidaLocaCasinoStationType::BlackjackTable: ++BJ; if (!FirstPlayable) FirstPlayable = *It; break;
			case EVidaLocaCasinoStationType::RouletteTable: ++Rou; break;
			case EVidaLocaCasinoStationType::PokerTable: ++Poker; break;
			default: ++Doors; break;
			}
		}
		for (TActorIterator<AWheeledVehiclePawn> It(World); It; ++It) { ++Cars; }
		for (TActorIterator<AVidaLocaSecretDiscovery> It(World); It; ++It) { ++Secrets; }

		bool bStationTestOk = true;
		if (FirstPlayable)
		{
			const bool bSat = FirstPlayable->Interact(Char);
			const bool bHudOpen = HUD->IsCasinoStationUIOpen();
			FirstPlayable->StandUp(Char);
			bStationTestOk = bSat && bHudOpen && !HUD->IsCasinoStationUIOpen();
		}
		RecordProGamerCheck(
			TEXT("WorldActorsAndCasinoInteraction"),
			bStationTestOk,
			FString::Printf(TEXT("Cars=%d Secrets=%d Slots=%d BJ=%d Rou=%d Poker=%d Doors=%d StationFlow=%d"), Cars, Secrets, Slots, BJ, Rou, Poker, Doors, bStationTestOk ? 1 : 0));

		WriteProGamerReportAndQuit();
	}
}

void AVidaLocaGameMode::WriteProGamerReportAndQuit()
{
	bProGamerTestActive = false;
	const FString LevelName = UGameplayStatics::GetCurrentLevelName(this, true);

	TArray<float> Sorted = ProGamerFrameTimesMs;
	Sorted.Sort();
	double SumMs = 0.0;
	for (float Ms : Sorted) { SumMs += Ms; }
	const int32 Count = Sorted.Num();
	const double AvgMs = Count > 0 ? SumMs / Count : 0.0;
	const double MaxMs = Count > 0 ? Sorted.Last() : 0.0;
	const double P99Ms = Count > 0 ? Sorted[FMath::Clamp(FMath::FloorToInt(Count * 0.99f), 0, Count - 1)] : 0.0;
	const double AvgFps = AvgMs > 0.001 ? 1000.0 / AvgMs : 0.0;
	const double MinFps = MaxMs > 0.001 ? 1000.0 / MaxMs : 0.0;
	const double P99Fps = P99Ms > 0.001 ? 1000.0 / P99Ms : 0.0;

	const FString ChecksJoined = FString::Join(ProGamerChecksJson, TEXT(","));
	const FString ReportJson = FString::Printf(
		TEXT("{\"level\":\"%s\",\"frames\":%d,\"avgFps\":%.1f,\"minFps\":%.1f,\"p99Fps\":%.1f,\"avgFrameMs\":%.2f,\"checks\":[%s]}"),
		*LevelName,
		Count,
		AvgFps,
		MinFps,
		P99Fps,
		AvgMs,
		*ChecksJoined);

	const FString OutPath = FPaths::Combine(FPaths::ProjectSavedDir(), FString::Printf(TEXT("ProGamerReport_%s.json"), *LevelName));
	FFileHelper::SaveStringToFile(ReportJson, *OutPath);
	UE_LOG(LogTemp, Warning, TEXT("[ProGamerTest] SAVED REPORT -> %s : %s"), *OutPath, *ReportJson);

	FPlatformMisc::RequestExit(false);
}
