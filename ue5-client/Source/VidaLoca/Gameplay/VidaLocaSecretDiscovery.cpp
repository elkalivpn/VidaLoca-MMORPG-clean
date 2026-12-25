#include "VidaLocaSecretDiscovery.h"
#include "Components/PointLightComponent.h"
#include "Components/SphereComponent.h"
#include "Engine/GameInstance.h"
#include "GameFramework/PlayerController.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Gameplay/VidaLocaEffectsSubsystem.h"
#include "Gameplay/VidaLocaExplorationSubsystem.h"
#include "Network/VidaLocaApiSubsystem.h"
#include "UI/VidaLocaHUD.h"

AVidaLocaSecretDiscovery::AVidaLocaSecretDiscovery()
{
	PrimaryActorTick.bCanEverTick = false;

	SceneRoot = CreateDefaultSubobject<USceneComponent>(TEXT("SceneRoot"));
	SetRootComponent(SceneRoot);

	TriggerSphere = CreateDefaultSubobject<USphereComponent>(TEXT("TriggerSphere"));
	TriggerSphere->SetupAttachment(SceneRoot);
	TriggerSphere->InitSphereRadius(200.0f);
	TriggerSphere->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
	TriggerSphere->SetCollisionResponseToAllChannels(ECR_Ignore);
	TriggerSphere->SetCollisionResponseToChannel(ECC_Pawn, ECR_Overlap);
	TriggerSphere->SetGenerateOverlapEvents(true);

	SubtleBeaconLight = CreateDefaultSubobject<UPointLightComponent>(TEXT("SubtleBeaconLight"));
	SubtleBeaconLight->SetupAttachment(SceneRoot);
	SubtleBeaconLight->SetRelativeLocation(FVector(0.0f, 0.0f, 65.0f));
	SubtleBeaconLight->SetIntensity(1800.0f);
	SubtleBeaconLight->SetAttenuationRadius(340.0f);
	SubtleBeaconLight->SetLightColor(FLinearColor(1.0f, 0.78f, 0.22f, 1.0f));
}

void AVidaLocaSecretDiscovery::BeginPlay()
{
	Super::BeginPlay();

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaExplorationSubsystem* Expl = GI->GetSubsystem<UVidaLocaExplorationSubsystem>())
		{
			bDiscovered = Expl->IsSecretDiscovered(SecretId);
		}
	}

	if (SubtleBeaconLight)
	{
		SubtleBeaconLight->SetVisibility(!bDiscovered);
	}

	if (TriggerSphere)
	{
		TriggerSphere->OnComponentBeginOverlap.AddUniqueDynamic(this, &AVidaLocaSecretDiscovery::HandleOverlapBegin);
		TriggerSphere->OnComponentEndOverlap.AddUniqueDynamic(this, &AVidaLocaSecretDiscovery::HandleOverlapEnd);
	}
}

FString AVidaLocaSecretDiscovery::GetPromptText() const
{
	if (bDiscovered)
	{
		return TEXT("");
	}
	return FString::Printf(TEXT("[E] Investigar secreto: %s"), *SecretTitle);
}

bool AVidaLocaSecretDiscovery::ClaimSecret(AVidaLocaCharacter* Player)
{
	if (!Player || bDiscovered)
	{
		return false;
	}

	bDiscovered = true;
	if (SubtleBeaconLight)
	{
		SubtleBeaconLight->SetVisibility(false);
	}

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaExplorationSubsystem* Expl = GI->GetSubsystem<UVidaLocaExplorationSubsystem>())
		{
			Expl->RegisterSecretDiscovery(SecretId, SecretTitle, RewardSummary);
		}

		if (UVidaLocaEffectsSubsystem* Fx = GI->GetSubsystem<UVidaLocaEffectsSubsystem>())
		{
			Fx->PlaySecretDiscovery(GetWorld(), GetActorLocation());
		}

		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			if (!Api->GetAccessToken().IsEmpty())
			{
				Api->ExecuteStreetAction(TEXT("negocio_gris"));
			}
		}
	}

	if (SecretType == EVidaLocaSecretType::LegendaryWeapon)
	{
		Player->UnlockLegendaryWeapon(SecretTitle, 0.0f);
	}

	if (APlayerController* PC = Cast<APlayerController>(Player->GetController()))
	{
		if (AVidaLocaHUD* HUD = Cast<AVidaLocaHUD>(PC->GetHUD()))
		{
			HUD->StartCinematicIntroBanner(
				FString::Printf(TEXT("SECRETO DESCUBIERTO: %s"), *SecretTitle),
				RewardSummary,
				4.0f);
			HUD->PushNarrativeFeed(FString::Printf(TEXT("RECOMPENSA UNICA: %s"), *RewardSummary));
		}
	}

	Player->ClearNearbySecret(this);
	return true;
}

void AVidaLocaSecretDiscovery::HandleOverlapBegin(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32,
	bool,
	const FHitResult&)
{
	if (bDiscovered)
	{
		return;
	}
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled())
		{
			Char->SetNearbySecret(this);
		}
	}
}

void AVidaLocaSecretDiscovery::HandleOverlapEnd(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32)
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled())
		{
			Char->ClearNearbySecret(this);
		}
	}
}
